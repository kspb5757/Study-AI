"""Learning mode definitions and prompt instructions."""

DEFAULT_MODE = "beginner"
MODES = {"beginner", "exam", "deep"}

_MODE_INSTRUCTIONS = {
    "beginner": (
        "Explain in simple language using short sentences and everyday analogies. "
        "Define every term the first time you use it, and include one worked example."
    ),
    "exam": (
        "Be concise and point-form. Focus on likely exam questions, key definitions, "
        "formulas, common mistakes, and marks-oriented wording."
    ),
    "deep": (
        "Provide detailed, step-by-step reasoning. Cover edge cases, links between "
        "concepts, and include challenging application questions."
    ),
}

_SUMMARY_MODE_INSTRUCTIONS = {
    "beginner": (
        "Write a fuller, well-structured overview (about 1.5x normal detail) in plain, beginner-friendly language using short sentences. "
        "Define every technical term on first use, include at least one everyday analogy in the summary, "
        "and walk through one concrete worked example. Make keyPoints 8 to 12 simple foundational takeaways (fewer only if the source is very short), "
        "plus brief topicExplanations and importantTerms."
    ),
    "exam": (
        "Write a fuller, crisp, exam-focused overview (about 1.5x normal detail). "
        "Prioritize high-yield definitions, formulas or rules, common exam mistakes/traps, and marks-oriented phrasing. "
        "Make keyPoints 8 to 12 rapid exam-revision bullets (fewer only if the source is very short), "
        "plus brief topicExplanations and importantTerms."
    ),
    "deep": (
        "Write a fuller, analytical overview (about 1.5x normal detail) with step-by-step reasoning. "
        "Explain underlying mechanisms, edge cases, exceptions, and connections between concepts. "
        "Make keyPoints 8 to 12 nuanced takeaways (fewer only if the source is very short), "
        "plus brief topicExplanations and importantTerms."
    ),
}

_FLASHCARD_MODE_INSTRUCTIONS = {
    "beginner": (
        "Design beginner-friendly cards: ask simple 'What is...' or 'Why does...' questions on the front, "
        "and give clear plain-language answers with a brief analogy or simple example on the back."
    ),
    "exam": (
        "Design high-yield exam-prep cards: test exact definitions, formulas, distinctions, and common exam traps on the front, "
        "with crisp, marks-ready answers on the back."
    ),
    "deep": (
        "Design challenging deep-understanding cards: ask 'How/Why', edge-case, comparison, and application questions on the front, "
        "with step-by-step reasoning on the back."
    ),
}

_QUIZ_MODE_INSTRUCTIONS = {
    "beginner": (
        "Focus on foundational recall and comprehension. Prefer mostly mcq and true_false questions when those types are allowed, "
        "keep wording simple, and include a helpful hint in each question's explanation."
    ),
    "exam": (
        "Focus on exam readiness: write concise, exam-style questions including short_answer questions when allowed, "
        "emphasizing exact definitions, formulas, and common exam mistakes."
    ),
    "deep": (
        "Focus on deep mastery: write challenging application, edge-case, and multi-step reasoning questions, "
        "including more short_answer questions when allowed, testing links between concepts."
    ),
}


def mode_instructions(mode=DEFAULT_MODE):
    """Return prompt guidance for the requested learning mode."""
    if not isinstance(mode, str) or mode not in MODES:
        mode = DEFAULT_MODE
    return _MODE_INSTRUCTIONS[mode]


def summary_mode_instructions(mode=DEFAULT_MODE):
    """Return summary-specific prompt guidance for the requested learning mode."""
    if not isinstance(mode, str) or mode not in MODES:
        mode = DEFAULT_MODE
    return _SUMMARY_MODE_INSTRUCTIONS[mode]


def flashcard_mode_instructions(mode=DEFAULT_MODE):
    """Return flashcard-specific prompt guidance for the requested learning mode."""
    if not isinstance(mode, str) or mode not in MODES:
        mode = DEFAULT_MODE
    return _FLASHCARD_MODE_INSTRUCTIONS[mode]


def quiz_mode_instructions(mode=DEFAULT_MODE):
    """Return quiz-specific prompt guidance for the requested learning mode."""
    if not isinstance(mode, str) or mode not in MODES:
        mode = DEFAULT_MODE
    return _QUIZ_MODE_INSTRUCTIONS[mode]
