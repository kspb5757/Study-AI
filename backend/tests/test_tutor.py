from services.retrieval import retrieve


def auth_header(token):
    return {"Authorization": f"Bearer {token}"}


def register_user(client, name="Rae", email="rae@example.test", password="correct-horse"):
    response = client.post("/api/auth/register", json={"name": name, "email": email, "password": password})
    assert response.status_code == 201
    return response.get_json()


def _seed_material(app, user_id, pages, title="Biology Textbook", filename="biology.pdf", page_kind="page", topics=None):
    db = app.extensions["studyai_db"]
    material_id = db.add("materials", {
        "userId": user_id,
        "title": title,
        "filename": filename,
        "preview": pages[0][1][:600],
        "pageCount": max(p for p, _ in pages),
        "pageKind": page_kind,
        "topics": topics if topics is not None else ["Cells", "Mitosis", "Photosynthesis"],
    })
    for idx, (page_num, text) in enumerate(pages):
        db.add("chunks", {
            "userId": user_id,
            "materialId": material_id,
            "page": page_num,
            "index": idx,
            "text": text,
        })
    return material_id


def test_bm25_retrieval_ranks_relevant_chunks_and_caps_at_five():
    chunks = [
        {"page": i, "index": i - 1, "text": f"Unrelated notes about history event number {i}."}
        for i in range(1, 9)
    ]
    chunks.append({"page": 9, "index": 8, "text": "Mitochondria generate ATP energy through cellular respiration."})
    chunks.append({"page": 10, "index": 9, "text": "ATP synthase sits inside mitochondria membranes for respiration."})

    results = retrieve(chunks, "How do mitochondria produce ATP?", top_k=5)
    assert len(results) == 2
    assert {row["page"] for row in results} == {9, 10}


def test_tutor_page_shortcut_loads_requested_pages_and_drops_invented_citations(client, app, monkeypatch):
    user = register_user(client)
    material_id = _seed_material(app, user["user"]["id"], [
        (1, "Intro about study habits."),
        (20, "Page twenty discusses light reactions and chlorophyll."),
        (21, "Page twenty-one explains ATP and NADPH formation."),
        (25, "Page twenty-five covers the Calvin cycle and sugar synthesis."),
    ])
    captured = []

    def fake_groq(system, prompt):
        captured.append((system, prompt))
        return {
            "answer": "The Calvin cycle builds sugars [p. 25] using ATP [p. 99].",
            "citationPages": [25, 99, True, "bad"],
            "grounded": True,
        }

    monkeypatch.setattr("routes.tutor.call_groq_json", fake_groq)
    res = client.post("/api/tutor/ask", headers=auth_header(user["token"]), json={
        "materialId": material_id,
        "question": "Summarise page 25",
    })
    assert res.status_code == 200
    data = res.get_json()
    assert data["grounded"] is True
    assert [c["page"] for c in data["citations"]] == [25]
    assert "Calvin cycle" in data["citations"][0]["snippet"]
    assert "PASSAGE (page 25):" in captured[0][1]
    assert "PASSAGE (page 20):" not in captured[0][1]
    assert "[p. N]" in captured[0][0]

    # Range shortcut: pages 20-21
    range_res = client.post("/api/tutor/ask", headers=auth_header(user["token"]), json={
        "materialId": material_id,
        "question": "Compare pages 20-21",
    })
    assert range_res.status_code == 200
    assert "PASSAGE (page 20):" in captured[1][1]
    assert "PASSAGE (page 21):" in captured[1][1]


def test_tutor_chapter_shortcut_loads_up_to_six_pages(client, app, monkeypatch):
    user = register_user(client)
    pages = [(i, f"Filler text on page {i}.") for i in range(1, 12)]
    pages[2] = (3, "Chapter 3\nCellular Respiration begins here.")
    material_id = _seed_material(app, user["user"]["id"], pages)

    captured = []
    monkeypatch.setattr("routes.tutor.call_groq_json", lambda _s, prompt: (
        captured.append(prompt) or {"answer": "Chapter 3 explains respiration [p. 3].", "citationPages": [3], "grounded": True}
    ))
    res = client.post("/api/tutor/ask", headers=auth_header(user["token"]), json={
        "materialId": material_id,
        "question": "Explain Chapter 3",
    })
    assert res.status_code == 200
    assert "PASSAGE (page 3):" in captured[0]
    assert "PASSAGE (page 8):" in captured[0]
    assert "PASSAGE (page 9):" not in captured[0]


def test_tutor_grounded_false_and_allow_general_prefix(client, app, monkeypatch):
    user = register_user(client)
    material_id = _seed_material(app, user["user"]["id"], [
        (1, "Plants perform photosynthesis using sunlight."),
    ])
    headers = auth_header(user["token"])

    monkeypatch.setattr("routes.tutor.call_groq_json", lambda _s, _p: {
        "answer": "This is not in your document.",
        "citationPages": [],
        "grounded": False,
    })
    res = client.post("/api/tutor/ask", headers=headers, json={
        "materialId": material_id,
        "question": "What is quantum tunneling?",
    })
    assert res.status_code == 200
    assert res.get_json()["grounded"] is False
    assert res.get_json()["citations"] == []

    monkeypatch.setattr("routes.tutor.call_groq_json", lambda _s, _p: {
        "answer": "Quantum tunneling lets particles pass through barriers.",
        "citationPages": [],
        "grounded": False,
    })
    res_general = client.post("/api/tutor/ask", headers=headers, json={
        "materialId": material_id,
        "question": "What is quantum tunneling?",
        "allowGeneral": True,
    })
    assert res_general.status_code == 200
    assert res_general.get_json()["grounded"] is False
    assert res_general.get_json()["answer"].startswith("This is not in your document:")


def test_tutor_followup_uses_history_and_previous_citations_and_caps_at_six_turns(client, app, monkeypatch):
    user = register_user(client)
    material_id = _seed_material(app, user["user"]["id"], [
        (1, "Unrelated cover page."),
        (7, "Osmosis is the diffusion of water across a semipermeable membrane."),
        (8, "Active transport requires ATP energy."),
    ])
    headers = auth_header(user["token"])
    prompts = []

    def fake_groq(system, prompt):
        prompts.append((system, prompt))
        return {"answer": "Osmosis moves water [p. 7].", "citationPages": [7], "grounded": True}

    monkeypatch.setattr("routes.tutor.call_groq_json", fake_groq)

    first = client.post("/api/tutor/ask", headers=headers, json={
        "materialId": material_id,
        "question": "What is osmosis?",
    }).get_json()
    convo_id = first["conversationId"]
    assert [c["page"] for c in first["citations"]] == [7]

    # Follow-up "simplify" should include history and load page 7 directly from previous citations.
    follow = client.post("/api/tutor/ask", headers=headers, json={
        "materialId": material_id,
        "conversationId": convo_id,
        "question": "Simplify",
    })
    assert follow.status_code == 200
    assert "CONVERSATION HISTORY:" in prompts[-1][1]
    assert "What is osmosis?" in prompts[-1][1]
    assert "PASSAGE (page 7):" in prompts[-1][1]
    assert "simplify" in prompts[-1][0].lower()

    # Add more turns to verify only the last 6 are stored.
    for i in range(6):
        client.post("/api/tutor/ask", headers=headers, json={
            "materialId": material_id,
            "conversationId": convo_id,
            "question": f"Follow up {i}",
        })

    convo = client.get(f"/api/tutor/conversations/{convo_id}", headers=headers)
    assert convo.status_code == 200
    turns = convo.get_json()["turns"]
    assert len(turns) == 6
    assert turns[-1]["question"] == "Follow up 5"

    assert client.delete(f"/api/tutor/conversations/{convo_id}", headers=headers).status_code == 204
    assert client.get(f"/api/tutor/conversations/{convo_id}", headers=headers).status_code == 404


def test_tutor_ownership_check_and_section_labels_for_txt(client, app, monkeypatch):
    user_a = register_user(client, "A", "a@example.test")
    user_b = register_user(client, "B", "b@example.test")
    material_id = _seed_material(
        app, user_a["user"]["id"],
        [(2, "Section two covers Newton's second law F = ma.")],
        title="Physics Notes", filename="physics.txt", page_kind="section",
    )
    # User B cannot access User A's material.
    denied = client.post("/api/tutor/ask", headers=auth_header(user_b["token"]), json={
        "materialId": material_id,
        "question": "Explain section 2",
    })
    assert denied.status_code == 404

    captured = []
    monkeypatch.setattr("routes.tutor.call_groq_json", lambda system, prompt: (
        captured.append((system, prompt)) or {
            "answer": "Force equals mass times acceleration [section 2].",
            "citationPages": [2],
            "grounded": True,
        }
    ))
    ok = client.post("/api/tutor/ask", headers=auth_header(user_a["token"]), json={
        "materialId": material_id,
        "question": "Explain section 2",
    })
    assert ok.status_code == 200
    assert ok.get_json()["pageKind"] == "section"
    assert "[section N]" in captured[0][0]
    assert "PASSAGE (section 2):" in captured[0][1]


def test_tutor_generate_questions_from_page_returns_quiz(client, app, monkeypatch):
    user = register_user(client)
    material_id = _seed_material(
        app, user["user"]["id"],
        [
            (1, "Irrelevant page one content."),
            (25, "Page twenty-five explains DNA replication using helicase."),
        ],
        topics=["DNA", "Replication", "Enzymes"],
    )
    captured = []

    def fake_quiz_groq(_system, prompt):
        captured.append(prompt)
        return {
            "title": "Page 25 quiz",
            "questions": [
                {
                    "type": "mcq",
                    "question": "Which enzyme unwinds DNA?",
                    "options": ["Helicase", "Lipase", "Amylase", "Pepsin"],
                    "answer": "Helicase",
                    "explanation": "Helicase unwinds the double helix.",
                    "topic": "Enzymes",
                }
            ],
        }

    monkeypatch.setattr("routes.quiz.call_groq_json", fake_quiz_groq)
    res = client.post("/api/tutor/ask", headers=auth_header(user["token"]), json={
        "materialId": material_id,
        "question": "Generate questions from page 25",
    })
    assert res.status_code == 200
    payload = res.get_json()
    assert payload["grounded"] is True
    assert payload["quiz"]["quizId"]
    assert payload["quiz"]["questions"][0]["question"] == "Which enzyme unwinds DNA?"
    assert "helicase" in captured[0].lower()
    assert "irrelevant page one" not in captured[0].lower()
    assert client.get(f"/api/quiz/{payload['quiz']['quizId']}", headers=auth_header(user["token"])).status_code == 200


def test_tutor_spoken_style_returns_plain_spoken_text(client, app, monkeypatch):
    user = register_user(client)
    material_id = _seed_material(app, user["user"]["id"], [
        (4, "Water boils at one hundred degrees Celsius at sea level."),
    ])
    captured = []

    def fake_groq(system, prompt):
        captured.append((system, prompt))
        return {
            "answer": "**Water** boils at 100% purity [p. 4].\n- Keep it short & clear.",
            "citationPages": [4],
            "grounded": True,
        }

    monkeypatch.setattr("routes.tutor.call_groq_json", fake_groq)
    res = client.post("/api/tutor/ask", headers=auth_header(user["token"]), json={
        "materialId": material_id,
        "question": "When does water boil?",
        "style": "spoken",
    })
    assert res.status_code == 200
    data = res.get_json()
    assert "2 to 5 short sentences" in captured[0][0]
    assert "spell out numbers" in captured[0][0].lower()
    assert data["citations"][0]["page"] == 4
    spoken = data["spokenText"]
    assert "**" not in spoken
    assert "[p. 4]" not in spoken
    assert "%" not in spoken
    assert "percent" in spoken
    assert " and " in spoken
    assert spoken.startswith("Water boils")
