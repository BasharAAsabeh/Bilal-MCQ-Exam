import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

const SOURCES = [
  {
    filename: "combined_biology_mcq_exam(1).md",
    difficulty: "normal",
    difficultyLabel: "Normal",
    expected: { total: 198, en: 98, ar: 100 }
  },
  {
    filename: "combined_biology_mcq_exam_hard(1).md",
    difficulty: "hard",
    difficultyLabel: "Very Hard",
    expected: { total: 200, en: 100, ar: 100 }
  }
];

const EXPECTED = {
  total: 398,
  en: 198,
  ar: 200,
  normal: 198,
  hard: 200
};

const EXCLUDED_NORMAL_EN = new Set([66, 93]);
const KEY_MAP = new Map([
  ["A", "A"],
  ["B", "B"],
  ["C", "C"],
  ["D", "D"],
  ["أ", "A"],
  ["ا", "A"],
  ["ب", "B"],
  ["ج", "C"],
  ["د", "D"]
]);

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

async function main() {
  const allQuestions = [];

  for (const source of SOURCES) {
    const filePath = path.join(projectRoot, source.filename);
    const text = await readRequiredFile(filePath, source.filename);
    const answerMaps = parseAnswerKeys(text);
    const blocks = parseQuestionBlocks(text);
    const counters = { en: 0, ar: 0 };
    const sourceQuestions = [];

    for (const block of blocks) {
      const language = inferLanguage(block.raw);
      if (source.difficulty === "normal" && language === "en" && EXCLUDED_NORMAL_EN.has(block.number)) {
        continue;
      }

      const parsed = parseQuestionBlock(block, source, language);
      const correctKey = answerMaps[language].get(block.number) || answerMaps.any.get(block.number);
      if (!correctKey) {
        fail(`Missing answer key for ${source.filename}, ${language}, question ${block.number}.`);
      }

      counters[language] += 1;
      parsed.id = `${source.difficulty}-${language}-${String(counters[language]).padStart(3, "0")}`;
      parsed.correctKey = correctKey;
      parsed.hint = makeHint(language, parsed.parts.length > 0);
      sourceQuestions.push(parsed);
    }

    validateSource(source, sourceQuestions);
    allQuestions.push(...sourceQuestions);
  }

  validateAll(allQuestions);
  await writeDataset(allQuestions);

  console.log(`Generated ${allQuestions.length} questions in questions-data.js.`);
}

async function readRequiredFile(filePath, filename) {
  try {
    return await readFile(filePath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      fail(`Missing required source file: ${filename}. Place it in ${projectRoot} and rerun this script.`);
    }
    throw error;
  }
}

function parseQuestionBlocks(text) {
  const contentEnd = firstAnswerKeyHeadingIndex(text);
  const questionText = text.slice(0, contentEnd);
  const matches = [...questionText.matchAll(/^###\s*(\d+)\.\s*(.*)$/gmu)];
  const blocks = [];

  for (let index = 0; index < matches.length; index += 1) {
    const current = matches[index];
    const next = matches[index + 1];
    const start = current.index;
    const end = next ? next.index : questionText.length;
    const raw = questionText.slice(start, end).trim();
    const before = questionText.slice(0, start);
    blocks.push({
      number: Number(current[1]),
      headingText: current[2].trim(),
      section: nearestSection(before),
      raw
    });
  }

  if (blocks.length === 0) {
    fail("No question blocks found. Expected headings like `### 1.`.");
  }

  return blocks;
}

function firstAnswerKeyHeadingIndex(text) {
  for (const match of text.matchAll(/^#{1,6}\s*(.+)$/gmu)) {
    if (isAnswerKeyText(match[1])) {
      return match.index;
    }
  }
  return text.length;
}

function parseAnswerKeys(text) {
  const maps = {
    en: new Map(),
    ar: new Map(),
    any: new Map()
  };

  const sections = answerKeySections(text);
  if (sections.length === 0) {
    fail("No answer-key section found. Expected a heading containing `answer`, `answers`, `الإجابات`, or `مفتاح`.");
  }

  for (const section of sections) {
    let language = inferAnswerLanguage(section.heading, section.body);
    const lines = section.body.split(/\r?\n/);
    for (const line of lines) {
      if (/^#{1,6}\s+/.test(line)) {
        language = inferAnswerLanguage(line, "");
        continue;
      }

      for (const match of line.matchAll(/(\d{1,3})\s*[-–—:.)،]\s*([ABCDأابجد])(?:\b|$)/giu)) {
        const number = Number(match[1]);
        const key = normalizeKey(match[2]);
        if (!key) continue;
        maps[language].set(number, key);
      }
    }
  }

  return maps;
}

function answerKeySections(text) {
  const headingPattern = /^(#{1,6})\s*(.+)$/gmu;
  const headings = [...text.matchAll(headingPattern)];
  const sections = [];

  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index];
    const title = heading[2].trim();
    if (!isAnswerKeyText(title)) continue;

    const start = heading.index + heading[0].length;
    const level = heading[1].length;
    let end = text.length;

    for (let nextIndex = index + 1; nextIndex < headings.length; nextIndex += 1) {
      if (headings[nextIndex][1].length <= level) {
        end = headings[nextIndex].index;
        break;
      }
    }

    sections.push({
      heading: title,
      body: text.slice(start, end)
    });
  }

  return sections;
}

function parseQuestionBlock(block, source, language) {
  const lines = block.raw.split(/\r?\n/);
  const bodyLines = lines.slice(1).filter((line) => !isAnswerKeyText(line));
  const { promptLines, choices } = splitPromptAndChoices(bodyLines);

  if (choices.length !== 4) {
    fail(`Expected four choices in ${source.filename}, ${language}, question ${block.number}; found ${choices.length}.`);
  }

  const promptText = cleanMarkdown([block.headingText, ...promptLines].filter(Boolean).join("\n"));
  const { prompt, parts } = parseParts(promptText, source.difficulty, language);

  return {
    id: "",
    sourceFile: source.filename,
    difficulty: source.difficulty,
    difficultyLabel: source.difficultyLabel,
    language,
    section: block.section,
    originalNumber: block.number,
    prompt,
    parts,
    choices,
    correctKey: "",
    hint: ""
  };
}

function splitPromptAndChoices(lines) {
  const promptLines = [];
  const choices = [];
  let activeChoice = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const choiceMatch = trimmed.match(/^(?:[-*]\s*)?(?:\*\*)?([ABCDأابجد])\s*[.)\-:،]\s*(?:\*\*)?\s*(.+)$/iu);
    if (choiceMatch) {
      activeChoice = {
        key: normalizeKey(choiceMatch[1]),
        text: cleanMarkdown(choiceMatch[2])
      };
      choices.push(activeChoice);
      continue;
    }

    if (activeChoice) {
      activeChoice.text = cleanMarkdown(`${activeChoice.text} ${trimmed}`);
    } else {
      promptLines.push(trimmed);
    }
  }

  return { promptLines, choices };
}

function parseParts(text, difficulty, language) {
  if (difficulty !== "hard") {
    return { prompt: text, parts: [] };
  }

  const singleLine = text.replace(/\s+/g, " ").trim();
  const inline = singleLine.match(/^(.*?)(?:\bI\s*[).:-]\s*)(.*?)(?:\bII\s*[).:-]\s*)(.+)$/iu);
  if (inline) {
    return {
      prompt: cleanMarkdown(inline[1]) || hardPrompt(language),
      parts: [
        { label: "I", text: cleanMarkdown(inline[2]) },
        { label: "II", text: cleanMarkdown(inline[3]) }
      ]
    };
  }

  const lines = text.split(/\r?\n/);
  const remaining = [];
  const parts = [];
  for (const line of lines) {
    const match = line.trim().match(/^(I{1,2})\s*[).:-]\s*(.+)$/iu);
    if (match) {
      parts.push({ label: match[1].toUpperCase(), text: cleanMarkdown(match[2]) });
    } else {
      remaining.push(line);
    }
  }

  if (parts.length === 2) {
    return {
      prompt: cleanMarkdown(remaining.join(" ")) || hardPrompt(language),
      parts
    };
  }

  return { prompt: text, parts: [] };
}

function validateSource(source, questions) {
  const en = questions.filter((question) => question.language === "en").length;
  const ar = questions.filter((question) => question.language === "ar").length;

  if (questions.length !== source.expected.total) {
    fail(`${source.filename} produced ${questions.length} questions; expected ${source.expected.total}.`);
  }
  if (en !== source.expected.en || ar !== source.expected.ar) {
    fail(`${source.filename} language counts are en=${en}, ar=${ar}; expected en=${source.expected.en}, ar=${source.expected.ar}.`);
  }
}

function validateAll(questions) {
  const ids = new Set();
  const counts = {
    total: questions.length,
    en: questions.filter((question) => question.language === "en").length,
    ar: questions.filter((question) => question.language === "ar").length,
    normal: questions.filter((question) => question.difficulty === "normal").length,
    hard: questions.filter((question) => question.difficulty === "hard").length
  };

  for (const [key, expected] of Object.entries(EXPECTED)) {
    if (counts[key] !== expected) {
      fail(`Final ${key} count is ${counts[key]}; expected ${expected}.`);
    }
  }

  for (const question of questions) {
    if (ids.has(question.id)) fail(`Duplicate question ID: ${question.id}.`);
    ids.add(question.id);
    if (question.choices.length !== 4) fail(`${question.id} has ${question.choices.length} choices.`);
    if (!["A", "B", "C", "D"].includes(question.correctKey)) fail(`${question.id} has invalid correct key ${question.correctKey}.`);
    if (!question.choices.some((choice) => choice.key === question.correctKey)) fail(`${question.id} correct key does not match a choice.`);
    if (!question.hint) fail(`${question.id} is missing a hint.`);
  }
}

async function writeDataset(questions) {
  const output = [
    `window.BIOLOGY_QUESTIONS = Object.freeze(${JSON.stringify(questions, null, 2)});`,
    "window.BIOLOGY_QUESTIONS_META = Object.freeze({",
    `  generatedAt: ${JSON.stringify(new Date().toISOString())},`,
    `  total: ${questions.length}`,
    "});",
    ""
  ].join("\n");

  await writeFile(path.join(projectRoot, "questions-data.js"), output, "utf8");
}

function nearestSection(text) {
  const headings = [...text.matchAll(/^#{1,6}\s+(.+)$/gmu)]
    .map((match) => match[1].trim())
    .filter((heading) => !isAnswerKeyText(heading));
  return cleanMarkdown(headings.at(-1) || "Original section");
}

function inferLanguage(text) {
  const arabicChars = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const latinChars = (text.match(/[A-Za-z]/g) || []).length;
  return arabicChars > latinChars ? "ar" : "en";
}

function inferAnswerLanguage(heading, body) {
  const combined = `${heading}\n${body}`;
  if (/arabic|عربي|العربية|الإجابات العربية/i.test(combined)) return "ar";
  if (/english|انجليزي|إنجليزي|الإنجليزية/i.test(combined)) return "en";
  const detected = inferLanguage(combined);
  return detected === "ar" ? "ar" : "any";
}

function normalizeKey(value) {
  return KEY_MAP.get(String(value).trim().toUpperCase()) || KEY_MAP.get(String(value).trim()) || "";
}

function cleanMarkdown(value) {
  return String(value || "")
    .replace(/\*\*/g, "")
    .replace(/`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isAnswerKeyText(value) {
  return /answer\s*key|correct\s*answers|^answers$|مفتاح.*جابات|نموذج\s*الإجابة/i.test(String(value).trim());
}

function makeHint(language, hasParts) {
  if (language === "ar") {
    return hasParts
      ? "راجع الجزأين معا، ثم اختر الخيار الذي يطابقهما دون الاعتماد على جزء واحد فقط."
      : "قارن صياغة السؤال بكل خيار وانتبه للكلمات التي تغيّر المعنى.";
  }

  return hasParts
    ? "Check both parts together, then choose the option that satisfies the full prompt."
    : "Compare the wording of the question with each choice, paying attention to words that change the meaning.";
}

function hardPrompt(language) {
  return language === "ar"
    ? "اختر الخيار الوحيد الذي يجيب عن الجزأين إجابة صحيحة."
    : "Select the only option that answers both parts correctly.";
}

function fail(message) {
  throw new Error(`Build failed: ${message}`);
}
