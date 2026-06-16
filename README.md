# Biology MCQ Study Center

Single-page biology MCQ study site built from the project instruction file.

## Source Files

Place these two Markdown files in this folder:

```text
combined_biology_mcq_exam(1).md
combined_biology_mcq_exam_hard(1).md
```

They are the only accepted question and answer sources.

## Build The Question Data

```sh
node scripts/build-questions.mjs
```

The script generates `questions-data.js` and validates:

- 398 total questions
- 198 normal questions
- 200 very hard questions
- 198 English questions
- 200 Arabic questions
- four choices per question
- one valid correct answer per question
- no duplicate IDs

The normal English diagram questions 66 and 93 are excluded automatically.

## Run

Open `index.html` in a browser. No backend or external API is required.

Until the two source exam files are added and the build script succeeds, the page shows a data-ready message instead of questions.
