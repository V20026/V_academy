# Content Guidelines — V ACADEMY

## Voice

Write in clear, natural Persian. Keep the tone respectful, encouraging and scientifically careful. Introduce important English terms in parentheses with a Persian explanation. Avoid childish language, exaggerated claims and unexplained jargon.

## Teaching standard

Each stage must teach one coherent learning idea. Use a short hook, a substantial explanation and a usable example. Do not replace teaching content with headings, generic filler or a video placeholder. State what a system can and cannot do; distinguish a simplified analogy from the underlying mechanism.

## Per-stage content

- A descriptive title and a clear learning objective.
- One or more structured explanatory sections.
- At least one grounded example or visualization where appropriate.
- A key takeaway and, when relevant, a common misconception.
- A stage duration estimate that is plausible and not enforced.

## Per-lesson activities

Every lesson contains two purposeful activities. Activities must assess or apply the lesson's learning objective, provide useful feedback, and allow another attempt where appropriate. Avoid trick questions and feedback that merely says “wrong”. A correct answer explanation should explain why the choice fits; an incorrect answer should identify the misconception and offer a useful hint.

## Scientific care

- AI is a broad field; not every automated system uses machine learning.
- ML, deep learning and neural networks are related but not interchangeable terms.
- Features and labels are parts of a dataset representation, not universal fixed properties of the real-world objects.
- Classification predicts classes; regression predicts numeric values. Explain edge cases if introduced.
- Separate training, validation and test data and avoid suggesting that a single metric proves model quality.
- Explain that artificial neurons are mathematical units, not literal biological neurons.
- Describe Transformers and attention at the intended introductory level without implying that an attention score is a complete explanation of model reasoning.
- LLM outputs can be fluent and still be inaccurate. Encourage verification.
- Do not equate an educational recommendation rules engine with an independently trained AI model.

## Accessibility and cognitive load

Use short paragraphs, descriptive headings, readable contrast and consistent terminology. Keep one main concept in focus at a time. Provide alt text for meaningful visuals. Do not rely on colour alone. Support keyboard navigation and reduced motion.

## Privacy and safety

Use synthetic examples in exercises. Do not ask learners to upload personal data, private messages or sensitive records. Keep progress data minimal and explain optional account sync. Do not use manipulative streaks, forced timers or shame-based feedback.

## Content format

The canonical source is `content/ai-foundations/course.json`. The browser fallback `content/course-data.js` is generated from the same content and should be regenerated whenever the JSON source changes. Validate the course before saving or publishing through Admin Studio or the backend validator.
