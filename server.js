import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: "32kb" }));
app.use(express.static(path.join(__dirname, "public")));

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.OPENAI_API_KEY;
const MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";

app.post("/api/translate", async (req, res) => {
  try {
    const { text, direction = "zh-bi", style = "daily" } = req.body || {};
    if (!text || typeof text !== "string" || text.length > 5000) {
      return res.status(400).json({ error: "请输入有效内容（最多 5000 个字符）。" });
    }
    if (!API_KEY) return res.status(503).json({ error: "服务器尚未配置 OPENAI_API_KEY。" });

    const directionText = direction === "bi-zh"
      ? "Translate Bislama into natural Simplified Chinese."
      : "Translate Simplified Chinese into natural, locally understandable Vanuatu Bislama.";
    const styles = {
      daily: "Use natural everyday spoken language commonly understood in Port Vila. Avoid stiff literal translation.",
      formal: "Use clear, respectful and appropriately formal language.",
      business: "Use direct, clear language suitable for workplace and business communication.",
      strong: "Preserve a firm, upset or warning tone without adding threats or changing the meaning."
    };
    const instruction = `You are an expert Chinese–Bislama translator. ${directionText}
Style: ${styles[style] || styles.daily}
Keep the original meaning and tone. Do not explain, do not add quotation marks, and return only the translation. If the source is ambiguous, choose the most natural likely meaning.`;

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL,
        instructions: instruction,
        input: text
      })
    });
    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || "翻译服务暂时不可用。"
      });
    }
    const output = (data.output || [])
      .flatMap(item => item.content || [])
      .filter(item => item.type === "output_text")
      .map(item => item.text)
      .join("\n").trim();
    res.json({ translation: output || "没有收到翻译结果。" });
  } catch (err) {
    res.status(500).json({ error: "服务器连接失败，请稍后重试。" });
  }
});

app.get("/health", (_req, res) => res.json({ ok: true }));
app.listen(PORT, () => console.log(`Bislama Translator running on port ${PORT}`));
