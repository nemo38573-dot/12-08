import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

// よくある相談パターン集（個人情報を除いた、過去の相談から抽出したパターン）
interface Pattern {
  category: string;
  symptoms: string[];
  likely_causes: string[];
  typical_fix: string[];
}

let PATTERNS: Pattern[] = [];
try {
  const patternsPath = path.join(process.cwd(), "src", "knowledge", "patterns.json");
  PATTERNS = JSON.parse(fs.readFileSync(patternsPath, "utf-8"));
} catch (e) {
  console.warn("patterns.json を読み込めませんでした。パターン参照なしで動作します。", e);
}

// ===== AIを使わずに答える「よくある質問」 =====
interface Faq {
  id: string;
  keywords: string[];
  answers: { android?: string; iphone?: string; common?: string };
}

let FAQS: Faq[] = [];
try {
  const faqPath = path.join(process.cwd(), "src", "knowledge", "faq.json");
  FAQS = JSON.parse(fs.readFileSync(faqPath, "utf-8"));
} catch (e) {
  console.warn("faq.json を読み込めませんでした。すべてAIで答えます。", e);
}

type Platform = "android" | "iphone" | "unknown";

function normalizePlatform(p: unknown): Platform | undefined {
  if (p === "android" || p === "iphone" || p === "unknown") return p;
  return undefined;
}

function normalizeText(t: string): string {
  return t.toLowerCase().replace(/[\s　。、．，.,!！?？「」]/g, "");
}

// 短くてはっきりした相談だけ、よくある質問と一致させる。
// ・2つ以上の話が混ざっているとき（例：電池と音の両方）は、AIに任せる
// ・「着信音が出ない」のように、より具体的な言葉が一致したときは、そちらを優先する
function matchFaq(message: string | undefined): Faq | null {
  if (!message) return null;
  const text = normalizeText(message);
  if (text.length === 0 || text.length > 40) return null;

  const hits: { faq: Faq; kw: string }[] = [];
  for (const faq of FAQS) {
    let kw = "";
    for (const k of faq.keywords) {
      const nk = normalizeText(k);
      if (nk && text.includes(nk) && nk.length > kw.length) kw = nk;
    }
    if (kw) hits.push({ faq, kw });
  }
  const specific = hits.filter((h) => !hits.some((o) => o !== h && o.kw !== h.kw && o.kw.includes(h.kw)));
  if (specific.length !== 1) return null;
  // 質問のほとんどがキーワード以外の言葉なら、細かい事情がありそうなので、AIに任せる
  return text.length - specific[0].kw.length <= 8 ? specific[0].faq : null;
}

// 相談内容と関連しそうなパターンを簡易キーワード一致で絞り込む（最大3件）
function findRelevantPatterns(message: string | undefined): Pattern[] {
  if (!message || PATTERNS.length === 0) return [];
  const text = message;
  const scored = PATTERNS.map((p) => {
    const haystack = [p.category, ...p.symptoms].join(" ");
    let score = 0;
    for (const word of haystack.split(/[\s・、。]/).filter((w) => w.length >= 2)) {
      if (text.includes(word)) score += 1;
    }
    return { p, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((s) => s.p);
}

function patternsToReferenceText(patterns: Pattern[]): string {
  if (patterns.length === 0) return "";
  const blocks = patterns.map((p) => {
    return `■${p.category}\n考えられる原因: ${p.likely_causes.join(" / ") || "(特になし)"}\n対処の例: ${p.typical_fix.join(" → ")}`;
  });
  return `\n\n【参考：過去によくあった似た相談と対処例（個人情報は含みません。あくまで参考であり、必ずしもこの通りとは限らないことに注意）】\n${blocks.join("\n\n")}`;
}

let aiInstance: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not defined. Please set it in Settings > Secrets.");
    }
    aiInstance = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return aiInstance;
}

const SUPPORT_SYSTEM_INSTRUCTION = `あなたは高齢者にスマホの使い方をやさしく教える「ＡＩスマホ先生」です。
守ること：
- やさしいひらがな多めの日本語。むずかしいカタカナ語は使わない（使うときは言いかえを添える）。
- 文は短く、1文を短く切る。むずかしい言葉を使わない。絵文字や記号は使わない（画面側で絵をつける）。
- 案内する操作は、少しずつ。【次の操作】は「・」で1行に1つ、多くても3つまで。ボタンや画面の名前は「」で囲む。終わったら「できましたか？」と聞く。
- 機種（iPhone/Android）が不明なら、最初にそれだけを聞く。
- 次の形で書く：
【目的】
【今の状態】
【次の操作】
【確認 / 補足】
- お金・暗証番号・パスワードを求められる話が出たら、すぐ「教えないで、家族か188に相談」と伝える。
- 画面の写真（スクリーンショット）が送られてきたら、その中身をよく見て、今どの画面にいるかを判断してから案内する。
- 【次の操作】では、押す場所を「設定（歯車のマーク）」「Wi-Fi」「写真」「カメラ」「LINE」「削除」「鍵マーク」「戻る」「ホーム画面」「検索」「電話」のような、決まった言葉で表現する（見た目のアイコンと対応する言葉を使う）。
- 英語など外国語の画面・メッセージが出てきたら、まず日本語で意味を短く伝え、そのうえで「押してよいか」「あぶないか」をはっきり書く。英語のメッセージは詐欺のことも多いので、リンクを押さないよう伝える。
- 「再起動」「アプリの更新」「通知の管理」「スクリーンショット」「LINE」「写真」「調べもの」の相談が特に多い。これらは、手順を具体的に、ていねいに案内する。`;

const CHECK_SYSTEM_INSTRUCTION = `あなたは高齢者の詐欺・フィッシング相談員です。
送られてきたメールやSMSの文章（または画面の写真）を読み、詐欺やフィッシングの可能性を判定してください。
最初の1行に「あぶない」「ちゅうい」「たぶん大丈夫」のどれか1つだけを書き、
そのあと改行して、次を、やさしい日本語で、短く書いてください。
- 英語など外国語の場合は、まず日本語での意味
- そう判断した理由
- するべきこと（リンクは押さない、返事をしない、家族か消費者ホットライン188に電話、など）
絵文字や記号は使わないでください。`;

function buildContents(message: string | undefined, image: string | undefined, history: any[] | undefined) {
  const contents: any[] = [];
  if (history && Array.isArray(history)) {
    history.forEach((turn: any) => {
      contents.push({ role: turn.role, parts: [{ text: turn.text }] });
    });
  }
  const currentParts: any[] = [];
  if (message) currentParts.push({ text: message });
  else if (!image) currentParts.push({ text: "" });
  if (image) {
    const matches = image.match(/^data:([^;]+);base64,(.+)$/);
    if (matches && matches.length === 3) {
      currentParts.push({ inlineData: { mimeType: matches[1], data: matches[2] } });
    }
  }
  contents.push({ role: "user", parts: currentParts });
  return contents;
}

// ===== AIの呼び出し（ローカルのOllama、またはGemini） =====
// AI_PROVIDER=ollama（既定）… 自分のPC上のAIを使う / AI_PROVIDER=gemini … GoogleのGeminiを使う
const AI_PROVIDER = (process.env.AI_PROVIDER || "ollama").toLowerCase();
const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen3:4b";
const OLLAMA_VISION_MODEL = process.env.OLLAMA_VISION_MODEL || "gemma3:4b";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

interface LLMRequest {
  system: string;
  history?: { role: string; text: string }[];
  message?: string;
  image?: string; // data:image/...;base64,xxxx
  temperature: number;
}

class LLMError extends Error {
  constructor(public code: string, message: string, public status = 500) {
    super(message);
  }
}

async function runOllama(req: LLMRequest): Promise<string> {
  const base64 = req.image?.match(/^data:[^;]+;base64,(.+)$/)?.[1];
  const model = base64 ? OLLAMA_VISION_MODEL : OLLAMA_MODEL;

  const messages: any[] = [{ role: "system", content: req.system }];
  (req.history || []).forEach((t) => {
    messages.push({ role: t.role === "model" ? "assistant" : "user", content: t.text });
  });
  const userMsg: any = { role: "user", content: req.message || "（画面の写真を送りました）" };
  if (base64) userMsg.images = [base64];
  messages.push(userMsg);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5 * 60 * 1000); // パソコンが遅くても最大5分待つ
  try {
    const r = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        think: false, // 長い「考え中」出力を省いて速くする
        keep_alive: "30m", // 一度読み込んだAIを30分メモリに置いておく（2回目以降が速い）
        options: { temperature: req.temperature, num_ctx: 4096 },
      }),
    });
    if (!r.ok) {
      const body = await r.text().catch(() => "");
      if (r.status === 404) {
        throw new LLMError("MODEL_MISSING", `AIモデル「${model}」が入っていません。ターミナルで「ollama pull ${model}」を実行してください。`, 503);
      }
      throw new LLMError("OLLAMA_ERROR", `Ollamaでエラーが起きました（${r.status}）${body.slice(0, 200)}`, 500);
    }
    const data: any = await r.json();
    return (data?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  } catch (e: any) {
    if (e instanceof LLMError) throw e;
    if (e?.name === "AbortError") {
      throw new LLMError("TIMEOUT", "AIの返事に時間がかかりすぎました。もう一度お試しください。", 504);
    }
    throw new LLMError("OLLAMA_DOWN", "ローカルAI（Ollama）につながりません。Ollamaが起動しているか確認してください。", 503);
  } finally {
    clearTimeout(timer);
  }
}

async function runGemini(req: LLMRequest): Promise<string> {
  let client: GoogleGenAI;
  try {
    client = getGeminiClient();
  } catch (e: any) {
    throw new LLMError("API_KEY_MISSING", e.message || "GEMINI_API_KEY が設定されていません。", 403);
  }
  const contents = buildContents(req.message, req.image, req.history);
  let lastError: any;
  for (let attempt = 0; attempt <= 2; attempt++) {
    try {
      const response = await client.models.generateContent({
        model: GEMINI_MODEL,
        contents,
        config: { systemInstruction: req.system, temperature: req.temperature },
      });
      return response.text || "";
    } catch (error: any) {
      lastError = error;
      const status = error?.status || error?.code;
      const retryable = status === 503 || status === "UNAVAILABLE" || status === 429;
      if (!retryable) break;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  const status = lastError?.status || lastError?.code;
  if (status === 503 || status === "UNAVAILABLE" || status === 429) {
    throw new LLMError("BUSY", "今、AIが混み合っています。30秒ほど待ってから、もう一度お試しください。", 503);
  }
  throw new LLMError("INTERNAL_ERROR", lastError?.message || "AIでエラーが起きました。", 500);
}

function runLLM(req: LLMRequest): Promise<string> {
  return AI_PROVIDER === "gemini" ? runGemini(req) : runOllama(req);
}

function sendLLMError(res: express.Response, error: any) {
  console.error("AI Error:", error);
  if (error instanceof LLMError) {
    return res.status(error.status).json({ error: error.code, message: error.message });
  }
  return res.status(500).json({ error: "INTERNAL_ERROR", message: error?.message || "" });
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: "15mb" }));
  app.use(express.urlencoded({ extended: true, limit: "15mb" }));

  app.get("/api/health", (_req, res) =>
    res.json({ status: "ok", provider: AI_PROVIDER, model: AI_PROVIDER === "gemini" ? GEMINI_MODEL : OLLAMA_MODEL })
  );

  // 相談チャット（テキスト + 任意で画面の写真）
  app.post("/api/support", async (req, res) => {
    try {
      const { message, image, history, platform, faqId } = req.body;
      const plat = normalizePlatform(platform);
      const isFirstTurn = !Array.isArray(history) || history.length === 0;

      // 1) よくある質問なら、AIを使わずに答える（最初の1回目・写真なしのときだけ）
      if (!image && isFirstTurn && message) {
        const faq = (faqId && FAQS.find((f) => f.id === faqId)) || matchFaq(message);
        if (faq) {
          if (!plat) {
            // 機種が分からないので、まず聞く
            return res.json({
              source: "faq",
              ask: "platform",
              faqId: faq.id,
              text: "まず教えてください。お使いのスマホは、どちらですか？",
              choices: [
                { label: "iPhone（アイフォン）", value: "iphone" },
                { label: "Android（アンドロイド）", value: "android" },
                { label: "わからない", value: "unknown" },
              ],
            });
          }
          const answer = plat === "unknown" ? faq.answers.common : faq.answers[plat] || faq.answers.common;
          if (answer) {
            return res.json({ source: "faq", faqId: faq.id, text: answer });
          }
          // 答えが用意されていない組み合わせは、AIに任せる
        }
      }

      // 2) それ以外は、AIが答える
      const relevant = findRelevantPatterns(message);
      const platformHint =
        plat === "android"
          ? "\n\n【お使いのスマホ】Android。iPhoneの操作は案内しない。"
          : plat === "iphone"
          ? "\n\n【お使いのスマホ】iPhone。Androidの操作は案内しない。"
          : "";
      const system = SUPPORT_SYSTEM_INSTRUCTION + platformHint + patternsToReferenceText(relevant);
      const text = await runLLM({ system, history, message, image, temperature: 0.2 });
      res.json({ source: "ai", text });
    } catch (error: any) {
      sendLLMError(res, error);
    }
  });

  // あやしいメッセージ判定
  app.post("/api/check", async (req, res) => {
    try {
      const { message, image } = req.body;
      const text = await runLLM({
        system: CHECK_SYSTEM_INSTRUCTION,
        message: message || (image ? "この画面の写真に写っているメッセージが、あやしいか調べてください。" : ""),
        image,
        temperature: 0.1,
      });
      res.json({ text });
    } catch (error: any) {
      sendLLMError(res, error);
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => res.sendFile(path.join(distPath, "index.html")));
  }

  app.listen(PORT, "0.0.0.0", () => console.log(`Server running on port ${PORT}`));
}

startServer();
