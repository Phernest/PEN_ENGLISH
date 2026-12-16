import { fetchDataFile } from "@data-source";

// Static lightweight counts available immediately at boot (before lazy-loading heavy JSONs)
export const DATASET_META = {
  vocabCount: 387,
  quizCount: 500,
  readingCount: 10,
  writingCount: 52,
  speakingCount: 20,
  examVgCount: 40,
  examReadingCount: 2,
  feCloneCount: 10,
  feCloneQuestionCount: 400,
  guidedCount: 30
};

// Shared reactive-by-reference dataset store populated lazily on demand
export const db = {
  STUDY_PLAN: [],
  STUDY_PLAN_CRAM: [],
  UNIT_SUMMARY: [],
  TOTAL_READING_QUESTIONS: 50,
  DIAGNOSTIC_QUESTIONS: [],
  VOCAB_CARDS: [],
  EX_VI_MAP: {},
  THEORY_UNITS: [],
  WORKBOOK_UNITS: [],
  GUIDED_MODULES: [],
  QUIZ_QUESTIONS: [],
  READING_PASSAGES: [],
  WRITING_UNITS: [],
  WRITING_SUPPORT_BY_UNIT: {},
  WRITING_CONNECTOR_BANK: [],
  WRITING_ERROR_CLINIC: [],
  WRITING_TOPIC_COACH: {},
  WRITING_MASTER_GUIDE: null,
  EXAM_EXCLUSIVE_VG: [],
  EXAM_EXCLUSIVE_READING: [],
  FE_CLONE_EXAMS: [],
  FE_CLONE_QMAP: {},
  KNOWLEDGE_GRAPH: null,
  SPEAKING_DATA: null
};

const loadedMap = new Map();
const resolvedSet = new Set();

export function loadDataset(name) {
  if (loadedMap.has(name)) return loadedMap.get(name);
  const p = fetchDataFile(name).then(data => {
    switch (name) {
      case "study-plan":
        db.STUDY_PLAN = data.STUDY_PLAN;
        db.STUDY_PLAN_CRAM = data.STUDY_PLAN_CRAM;
        db.UNIT_SUMMARY = data.UNIT_SUMMARY || [];
        if (data.TOTAL_READING_QUESTIONS) db.TOTAL_READING_QUESTIONS = data.TOTAL_READING_QUESTIONS;
        break;
      case "diagnostic":
        db.DIAGNOSTIC_QUESTIONS = data;
        break;
      case "vocab":
        db.VOCAB_CARDS = data.VOCAB_CARDS;
        db.EX_VI_MAP = data.EX_VI_MAP;
        break;
      case "theory":
        db.THEORY_UNITS = data;
        break;
      case "workbook":
        db.WORKBOOK_UNITS = data;
        break;
      case "guided":
        db.GUIDED_MODULES = data;
        break;
      case "quiz":
        db.QUIZ_QUESTIONS = data;
        break;
      case "reading":
        db.READING_PASSAGES = data;
        break;
      case "writing":
        db.WRITING_UNITS = data.WRITING_UNITS;
        db.WRITING_SUPPORT_BY_UNIT = data.WRITING_SUPPORT_BY_UNIT;
        db.WRITING_CONNECTOR_BANK = data.WRITING_CONNECTOR_BANK || [];
        db.WRITING_ERROR_CLINIC = data.WRITING_ERROR_CLINIC || [];
        db.WRITING_TOPIC_COACH = data.WRITING_TOPIC_COACH || {};
        db.WRITING_MASTER_GUIDE = data.WRITING_MASTER_GUIDE || null;
        break;
      case "exam":
        db.EXAM_EXCLUSIVE_VG = data.EXAM_EXCLUSIVE_VG;
        db.EXAM_EXCLUSIVE_READING = data.EXAM_EXCLUSIVE_READING;
        break;
      case "fe-clones": {
        const list = Array.isArray(data?.FE_CLONE_EXAMS) ? data.FE_CLONE_EXAMS : [];
        db.FE_CLONE_EXAMS = list;
        const qmap = {};
        list.forEach(ex => {
          (ex.questions || []).forEach(q => { qmap[q.id] = q; });
        });
        db.FE_CLONE_QMAP = qmap;
        break;
      }
      case "knowledge-graph":
        db.KNOWLEDGE_GRAPH = data;
        break;
      case "speaking":
        db.SPEAKING_DATA = data;
        break;
      default:
        break;
    }
    resolvedSet.add(name);
    return data;
  }).catch(err => {
    loadedMap.delete(name);
    throw err;
  });
  loadedMap.set(name, p);
  return p;
}

export function isDatasetLoaded(name) {
  return resolvedSet.has(name);
}

export function areDatasetsReady(names = []) {
  return names.every(n => resolvedSet.has(n));
}

export async function ensureDatasets(names) {
  if (areDatasetsReady(names)) return;
  await Promise.all(names.map(loadDataset));
}

const PRELOAD_CORE_LIST = ["study-plan", "workbook", "theory", "vocab", "knowledge-graph", "reading", "quiz", "writing", "exam", "fe-clones", "speaking"];
let _preloaded = false;
export function preloadCoreDatasets() {
  if (_preloaded) return;
  _preloaded = true;
  PRELOAD_CORE_LIST.forEach(name => {
    loadDataset(name).catch(() => {});
  });
}
