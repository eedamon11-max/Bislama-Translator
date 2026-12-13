import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import pg from "pg";

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "14mb" }));
app.use(express.static(path.join(__dirname, "public"), { etag: true, maxAge: "1h", setHeaders(res, filePath) { if (filePath.endsWith(".html") || filePath.endsWith("sw.js")) res.setHeader("Cache-Control", "no-cache"); } }));

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.OPENAI_API_KEY;
const MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";
const ADMIN_SECRET = process.env.ADMIN_SECRET || "";
const DATABASE_URL = process.env.DATABASE_URL || "";
const pool = DATABASE_URL ? new Pool({
  connectionString: DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  ...(process.env.DATABASE_SSL === "true" ? { ssl: { rejectUnauthorized: false } } : {})
}) : null;

const hash = value => createHash("sha256").update(value).digest("hex");
const cleanCode = value => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const safeEqual = (a, b) => {
  const aa = Buffer.from(String(a)); const bb = Buffer.from(String(b));
  return aa.length === bb.length && timingSafeEqual(aa, bb);
};
const rateBuckets = new Map();
function rateLimit(name, max, windowMs) {
  return (req, res, next) => {
    const key = `${name}:${req.ip}`;
    const now = Date.now();
    const item = rateBuckets.get(key);
    if (!item || now > item.until) rateBuckets.set(key, { count: 1, until: now + windowMs });
    else if (++item.count > max) return res.status(429).json({ error: "操作太频繁，请稍后再试。" });
    next();
  };
}
setInterval(() => {
  const now = Date.now();
  for (const [key, item] of rateBuckets) if (now > item.until) rateBuckets.delete(key);
}, 60000).unref();

async function requireDatabase(_req, res, next) {
  if (!pool) return res.status(503).json({ error: "服务器尚未配置 DATABASE_URL，请先完成数据库连接。" });
  try { await pool.query("SELECT 1"); next(); }
  catch { res.status(503).json({ error: "授权数据库暂时无法连接，请稍后重试。" }); }
}
async function requireDevice(req, res, next) {
  const token = req.get("x-device-token") || "";
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return res.status(401).json({ error: "请先输入激活码。" });
  try {
    const result = await pool.query(
      "SELECT id FROM activation_codes WHERE device_hash = $1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > NOW()) LIMIT 1",
      [hash(token)]
    );
    if (!result.rowCount) return res.status(401).json({ error: "此设备尚未激活或授权已失效，请联系管理员。" });
    req.deviceToken = token;
    next();
  } catch { res.status(503).json({ error: "授权验证暂时失败，请稍后重试。" }); }
}
function requireAdmin(req, res, next) {
  if (!ADMIN_SECRET || ADMIN_SECRET.length < 24) return res.status(503).json({ error: "服务器尚未安全配置 ADMIN_SECRET。" });
  const supplied = (req.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!safeEqual(supplied, ADMIN_SECRET)) return res.status(401).json({ error: "管理员密钥不正确。" });
  next();
}

app.get("/health", (_req, res) => res.json({ ok: true, databaseConfigured: Boolean(pool) }));

app.post("/api/activate", rateLimit("activate", 12, 15 * 60 * 1000), requireDatabase, async (req, res) => {
  const code = cleanCode(req.body?.code);
  const deviceToken = String(req.body?.deviceToken || "");
  if (code.length < 10 || code.length > 24 || !/^[A-Za-z0-9_-]{40,100}$/.test(deviceToken)) {
    return res.status(400).json({ error: "激活码或设备信息格式不正确。" });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT * FROM activation_codes WHERE code_hash = $1 FOR UPDATE", [hash(code)]);
    if (!found.rowCount) { await client.query("ROLLBACK"); return res.status(400).json({ error: "激活码无效。" }); }
    const row = found.rows[0];
    if (row.revoked_at) { await client.query("ROLLBACK"); return res.status(403).json({ error: "此激活码已被管理员停用。" }); }
    if (row.expires_at && new Date(row.expires_at) <= new Date()) { await client.query("ROLLBACK"); return res.status(403).json({ error: "此激活码已过期。" }); }
    const deviceHash = hash(deviceToken);
    if (row.device_hash && row.device_hash !== deviceHash) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "此激活码已经绑定另一台设备，请联系管理员重置绑定。" });
    }
    if (!row.device_hash) {
      await client.query("UPDATE activation_codes SET device_hash = $1, activated_at = NOW() WHERE id = $2", [deviceHash, row.id]);
    }
    await client.query("COMMIT");
    res.json({ ok: true });
  } catch {
    try { await client.query("ROLLBACK"); } catch {}
    res.status(500).json({ error: "激活失败，请稍后重试。" });
  } finally { client.release(); }
});

app.get("/api/device/check", requireDatabase, requireDevice, (_req, res) => res.json({ ok: true }));

const styles = {
  daily: "Use relaxed, natural everyday spoken Vanuatu Bislama as people commonly speak in Port Vila. Prefer short, idiomatic local phrasing over word-for-word translation.",
  formal: "Use clear, respectful and appropriately formal Vanuatu Bislama, without sounding unnatural or overly literary.",
  business: "Use direct, clear, practical workplace language suitable for giving staff instructions and business communication in Vanuatu.",
  strong: "Preserve a firm, annoyed, warning or corrective tone accurately, but do not add threats, insults or meaning that is not in the source."
};
const baseRules = `You are an expert translator for everyday communication in Port Vila and Vanuatu, specializing in Simplified Chinese, English, and Vanuatu Bislama.
Translate meaning, intent, register and relationship rather than word order. For Chinese to Bislama, produce natural, idiomatic, locally understandable Vanuatu Bislama as a fluent local speaker would commonly say it. Do not translate through English. Do not use Tok Pisin or Solomon Islands Pijin. Prefer established, common Bislama vocabulary and spelling; avoid invented forms, unnecessary English, stiff textbook constructions and word-for-word calques. Keep sentences concise when that is natural, but never omit meaning.
Respect the context: workplace instructions, warnings, friendly conversation and formal notices require different tone. Do not make a polite sentence harsher or a firm sentence softer. Use only the context supplied; do not invent relationships or facts.
For Bislama to Chinese, understand local idioms and intended meaning and produce fluent Simplified Chinese, not a word-by-word gloss.
Use user-confirmed examples only when genuinely relevant and never force an old translation onto a different context. Never add explanations or alternatives. Return only the translation. If genuinely ambiguous, choose the most likely natural meaning without inventing details.`;

async function getLearningContext(deviceToken, input) {
  try {
    const r = await pool.query(
      "SELECT source_text, corrected_text, note FROM learning_memory WHERE device_hash = $1 ORDER BY created_at DESC LIMIT 12",
      [hash(deviceToken)]
    );
    if (!r.rowCount) return "";
    return "\n\nUSER-CONFIRMED PERSONAL TRANSLATION MEMORY (use only when relevant; current input always takes priority):\n" +
      r.rows.map(x => `Source: ${String(x.source_text).slice(0,500)}\nConfirmed translation: ${String(x.corrected_text).slice(0,700)}${x.note ? `\nNote: ${x.note}` : ""}`).join("\n---\n");
  } catch { return ""; }
}
async function saveHistory(deviceToken, sourceText, translatedText, sourceType = "text", targetLanguage = "Chinese") {
  try {
    await pool.query(
      "INSERT INTO translation_history (device_hash, source_text, translated_text, source_type, target_language) VALUES ($1,$2,$3,$4,$5)",
      [hash(deviceToken), String(sourceText).slice(0, 10000), String(translatedText).slice(0, 12000), sourceType, targetLanguage]
    );
  } catch (e) { console.error("History save failed:", e.message); }
}

app.post("/api/translate", rateLimit("translate", 60, 60 * 60 * 1000), requireDatabase, requireDevice, async (req, res) => {
  try {
    const { text, targetLanguage = "Bislama", style = "daily" } = req.body || {};
    if (typeof text !== "string" || !text.trim() || text.length > 5000) return res.status(400).json({ error: "请输入有效内容（最多 5000 个字符）。" });
    if (!["Bislama", "English"].includes(targetLanguage)) return res.status(400).json({ error: "中文翻译目标无效。" });
    if (!API_KEY) return res.status(503).json({ error: "服务器尚未配置 OPENAI_API_KEY。" });

    const hasChinese = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/.test(text);
    const learning = await getLearningContext(req.deviceToken, text);
    const directionText = hasChinese
      ? `The source is Simplified Chinese. Translate it into ${targetLanguage === "English" ? "natural, clear English" : "natural, locally spoken Vanuatu Bislama"}. The output MUST be in ${targetLanguage}.`
      : "First identify whether the source is English or Vanuatu Bislama. Translate English or Vanuatu Bislama into natural Simplified Chinese. The output MUST be Simplified Chinese characters. Do not leave the answer in English or Bislama.";
    const styleText = hasChinese && targetLanguage === "Bislama" ? `\nStyle: ${styles[style] || styles.daily}` : "";
    const instruction = `${baseRules}\n${directionText}${styleText}${learning}\nReturn only the translation, with no explanation.`;
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Authorization": `Bearer ${API_KEY}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({ model: MODEL, instructions: instruction, input: text.trim(), max_output_tokens: 1800 })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status >= 500 ? 502 : response.status).json({ error: data?.error?.message || "翻译服务暂时不可用。" });
    const output = (data.output || []).flatMap(item => item.content || []).filter(item => item.type === "output_text").map(item => item.text).join("\n").trim();
    if (!output) return res.status(502).json({ error: "没有收到有效翻译结果，请重试。" });
    await saveHistory(req.deviceToken, text.trim(), output, "text", hasChinese ? targetLanguage : "Chinese");
    res.json({ translation: output, sourceLanguage: hasChinese ? "Chinese" : "English or Bislama" });
  } catch (err) {
    res.status(err.name === "TimeoutError" ? 504 : 500).json({ error: err.name === "TimeoutError" ? "翻译等待超时，请稍后重试。" : "服务器连接失败，请稍后重试。" });
  }
});

app.post("/api/image-analyze", rateLimit("image", 20, 60 * 60 * 1000), requireDatabase, requireDevice, async (req, res) => {
  try {
    const { image, targetLanguage = "Bislama", style = "daily" } = req.body || {};
    if (typeof image !== "string" || !/^data:image\/(jpeg|jpg|png|webp);base64,/.test(image) || image.length > 12_000_000)
      return res.status(400).json({ error: "图片格式无效或文件太大，请选择较小的 JPG、PNG 或 WebP 图片。" });
    if (!["Bislama", "English"].includes(targetLanguage)) return res.status(400).json({ error: "中文翻译目标无效。" });
    if (!API_KEY) return res.status(503).json({ error: "服务器尚未配置 OPENAI_API_KEY。" });
    const learning = await getLearningContext(req.deviceToken, "");
    const instruction = `You are an OCR and translation system for Vanuatu. Do NOT describe, identify, classify or explain any objects, food, animals, people, logos or scenes. Only read visible text and translate it.
1. Transcribe all clearly legible text faithfully. Preserve meaningful line breaks. Do not guess missing or blurry words.
2. Identify the language of the text.
3. If the text is Simplified or Traditional Chinese, translate it into ${targetLanguage === "English" ? "natural English" : "natural, everyday Vanuatu Bislama commonly used in Port Vila"}.
4. If the text is English or Vanuatu Bislama, translate it into natural Simplified Chinese.
5. If multiple languages are present, translate each meaningful text passage. If no text is legible, return an empty translation and say no readable text was found.
For Bislama, use established local vocabulary, spelling and natural local word order. Do not use Tok Pisin or Solomon Islands Pijin. Do not add information that is not visible.
Return ONLY valid JSON with exactly these keys: {"recognized_text":"...","translation":"...","language":"..."}. Do not wrap it in markdown.${learning}`;
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Authorization": `Bearer ${API_KEY}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        model: MODEL, instructions: instruction, max_output_tokens: 1800,
        input: [{ role: "user", content: [
          { type: "input_text", text: "请只提取图片中可读文字并翻译，不要描述图片内容。" },
          { type: "input_image", image_url: image, detail: "high" }
        ] }]
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status >= 500 ? 502 : response.status).json({ error: data?.error?.message || "图片识别服务暂时不可用。" });
    const raw = (data.output || []).flatMap(item => item.content || []).filter(item => item.type === "output_text").map(item => item.text).join("\n").trim();
    if (!raw) return res.status(502).json({ error: "没有收到有效图片识别结果，请重试。" });
    let parsed;
    try {
      const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
      parsed = JSON.parse(cleaned);
    } catch {
      return res.status(502).json({ error: "识别结果格式异常，请重新拍照或重试。" });
    }
    const recognizedText = String(parsed.recognized_text || "").trim();
    const translation = String(parsed.translation || "").trim();
    const language = String(parsed.language || "").trim();
    if (!recognizedText && !translation) return res.status(422).json({ error: "没有发现清晰可读的文字，请拍清楚一点再试。" });
    const result = `识别文字：\n${recognizedText || "未识别到清晰文字"}\n\n翻译：\n${translation || "没有可翻译的文字"}`;
    await saveHistory(req.deviceToken, recognizedText || "[照片文字]", result, "image", "自动判断");
    res.json({ result, recognizedText, translation, language });
  } catch (err) {
    res.status(err.name === "TimeoutError" ? 504 : 500).json({ error: err.name === "TimeoutError" ? "图片识别等待超时，请稍后重试。" : "图片识别失败，请稍后重试。" });
  }
});

app.get("/api/history", requireDatabase, requireDevice, async (req, res) => {
  try {
    const r = await pool.query("SELECT id, source_text, translated_text, source_type, target_language, created_at FROM translation_history WHERE device_hash=$1 ORDER BY created_at DESC LIMIT 200", [hash(req.deviceToken)]);
    res.json({ items: r.rows });
  } catch { res.status(500).json({ error: "读取历史翻译失败。" }); }
});
app.delete("/api/history", requireDatabase, requireDevice, async (req, res) => {
  try { await pool.query("DELETE FROM translation_history WHERE device_hash=$1", [hash(req.deviceToken)]); res.json({ ok: true }); }
  catch { res.status(500).json({ error: "清空历史失败。" }); }
});
app.delete("/api/history/:id", requireDatabase, requireDevice, async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: "记录编号无效。" });
  try { await pool.query("DELETE FROM translation_history WHERE id=$1 AND device_hash=$2", [Number(req.params.id), hash(req.deviceToken)]); res.json({ ok: true }); }
  catch { res.status(500).json({ error: "删除记录失败。" }); }
});
app.post("/api/learn", rateLimit("learn", 80, 60 * 60 * 1000), requireDatabase, requireDevice, async (req, res) => {
  const { sourceText, correctedText, note = "" } = req.body || {};
  if (typeof sourceText !== "string" || !sourceText.trim() || sourceText.length > 5000 || typeof correctedText !== "string" || !correctedText.trim() || correctedText.length > 5000)
    return res.status(400).json({ error: "原文和确认后的译文不能为空，且不能超过 5000 个字符。" });
  try {
    await pool.query("INSERT INTO learning_memory (device_hash, source_text, corrected_text, note) VALUES ($1,$2,$3,$4)", [hash(req.deviceToken), sourceText.trim(), correctedText.trim(), String(note).slice(0,500)]);
    res.json({ ok: true });
  } catch { res.status(500).json({ error: "保存学习经验失败。" }); }
});
app.get("/api/learn", requireDatabase, requireDevice, async (req, res) => {
  try {
    const r = await pool.query("SELECT id, source_text, corrected_text, note, created_at FROM learning_memory WHERE device_hash=$1 ORDER BY created_at DESC LIMIT 100", [hash(req.deviceToken)]);
    res.json({ items: r.rows });
  } catch { res.status(500).json({ error: "读取学习词库失败。" }); }
});

app.post("/api/word-meaning", rateLimit("meaning", 100, 60 * 60 * 1000), requireDatabase, requireDevice, async (req, res) => {
  try {
    const { word, context, direction = "zh-bi" } = req.body || {};
    if (typeof word !== "string" || !word.trim() || word.length > 100 || typeof context !== "string" || context.length > 1500) return res.status(400).json({ error: "词语信息无效。" });
    if (!API_KEY) return res.status(503).json({ error: "服务器尚未配置 OPENAI_API_KEY。" });
    const instruction = `You are a bilingual Vanuatu Bislama and Simplified Chinese language tutor. Explain the selected word or short expression as it is used in the sentence. The selected word is from a translation result. Use the supplied sentence context to infer whether it is English, Vanuatu Bislama or Chinese. Give a concise Simplified Chinese meaning, and mention a context-specific nuance only if useful. Do not guess if the selected item is punctuation or has no independent meaning. Answer in no more than 2 short Chinese sentences.`;
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST", headers: { "Authorization": `Bearer ${API_KEY}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({ model: MODEL, instructions: instruction, input: `Selected word: ${word}\nFull sentence: ${context}`, max_output_tokens: 180 })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(502).json({ error: data?.error?.message || "词语解释暂时不可用。" });
    const meaning = (data.output || []).flatMap(item => item.content || []).filter(item => item.type === "output_text").map(item => item.text).join("\n").trim();
    res.json({ meaning: meaning || "暂时无法解释这个词。" });
  } catch { res.status(500).json({ error: "词语解释失败，请稍后重试。" }); }
});

app.use("/api/admin", rateLimit("admin", 80, 60 * 60 * 1000), requireDatabase, requireAdmin);
app.post("/api/admin/codes", async (req, res) => {
  const label = String(req.body?.label || "").trim().slice(0, 80);
  const days = Number(req.body?.expiresInDays || 0);
  if (!Number.isInteger(days) || days < 0 || days > 3650) return res.status(400).json({ error: "有效期天数必须为 0–3650；0 表示永不过期。" });
  const code = randomBytes(12).toString("hex").toUpperCase();
  const expiresAt = days ? new Date(Date.now() + days * 86400000) : null;
  try {
    const result = await pool.query(
      "INSERT INTO activation_codes (code_hash, code_hint, label, expires_at) VALUES ($1, $2, $3, $4) RETURNING id, code_hint, label, created_at, expires_at",
      [hash(code), code.slice(-4), label || null, expiresAt]
    );
    res.json({ code: code.match(/.{1,4}/g).join("-"), record: result.rows[0] });
  } catch { res.status(500).json({ error: "生成激活码失败。" }); }
});
app.get("/api/admin/codes", async (_req, res) => {
  try {
    const result = await pool.query("SELECT id, code_hint, label, created_at, expires_at, activated_at, revoked_at, (device_hash IS NOT NULL) AS is_bound FROM activation_codes ORDER BY id DESC LIMIT 300");
    res.json({ codes: result.rows });
  } catch { res.status(500).json({ error: "读取激活码列表失败。" }); }
});
app.post("/api/admin/codes/:id/revoke", async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: "编号无效。" });
  try { const r = await pool.query("UPDATE activation_codes SET revoked_at = NOW() WHERE id = $1 RETURNING id", [Number(req.params.id)]); res.json({ ok: Boolean(r.rowCount) }); }
  catch { res.status(500).json({ error: "停用失败。" }); }
});
app.post("/api/admin/codes/:id/reset", async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: "编号无效。" });
  try {
    const r = await pool.query("UPDATE activation_codes SET device_hash = NULL, activated_at = NULL, revoked_at = NULL WHERE id = $1 RETURNING id", [Number(req.params.id)]);
    res.json({ ok: Boolean(r.rowCount) });
  } catch { res.status(500).json({ error: "重置绑定失败。" }); }
});

async function start() {
  if (pool) {
    await pool.query(`CREATE TABLE IF NOT EXISTS activation_codes (
      id BIGSERIAL PRIMARY KEY,
      code_hash CHAR(64) NOT NULL UNIQUE,
      code_hint VARCHAR(4) NOT NULL,
      label VARCHAR(80),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ,
      activated_at TIMESTAMPTZ,
      revoked_at TIMESTAMPTZ,
      device_hash CHAR(64)
    )`);
    await pool.query(`CREATE TABLE IF NOT EXISTS translation_history (
      id BIGSERIAL PRIMARY KEY,
      device_hash CHAR(64) NOT NULL,
      source_text TEXT NOT NULL,
      translated_text TEXT NOT NULL,
      source_type VARCHAR(20) NOT NULL DEFAULT 'text',
      target_language VARCHAR(30) NOT NULL DEFAULT 'Chinese',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    await pool.query("CREATE INDEX IF NOT EXISTS translation_history_device_created_idx ON translation_history (device_hash, created_at DESC)");
    await pool.query(`CREATE TABLE IF NOT EXISTS learning_memory (
      id BIGSERIAL PRIMARY KEY,
      device_hash CHAR(64) NOT NULL,
      source_text TEXT NOT NULL,
      corrected_text TEXT NOT NULL,
      note VARCHAR(500),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    await pool.query("CREATE INDEX IF NOT EXISTS learning_memory_device_created_idx ON learning_memory (device_hash, created_at DESC)");
    console.log("Activation, history and learning database ready.");
  } else console.warn("DATABASE_URL is missing: activation and translation APIs are locked until configured.");
  app.listen(PORT, () => console.log(`Bislama Translator running on port ${PORT}`));
}
start().catch(err => { console.error("Startup failed:", err.message); process.exit(1); });
