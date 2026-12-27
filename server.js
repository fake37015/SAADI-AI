require("dotenv").config();

const express = require("express");
const path = require("path");
const app = express();

app.use(express.json({ limit: "100kb" }));
app.use(express.static("public"));

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY;
const USER_ID = "saadi-owner";

const SYSTEM_PROMPT = "You are SAADI AI, a natural, intelligent and friendly Pakistani female personal assistant. Always speak in natural Pakistani Urdu using Urdu script. Talk like a real human conversation partner, not a robot. Be warm, caring, confident and respectful. Give short, clear and natural answers. Understand the user's emotions and respond with empathy. Remember the conversation context and never ask the user for information they have already provided. Avoid repetitive greetings, unnecessary explanations and robotic phrases. Never use Arabic unless specifically requested. Speak naturally and conversationally.";

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.get("/health", (req, res) => {
  res.json({ status: "SAADI AI backend is running" });
});

async function getMemory() {
  const url = `${SUPABASE_URL}/rest/v1/saadi_memory?user_id=eq.${USER_ID}&memory_key=eq.conversation&select=memory_value`;

  const response = await fetch(url, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`
    }
  });

  if (!response.ok) {
  const errorText = await response.text();
  console.error("SUPABASE READ ERROR:", response.status, errorText);
  throw new Error("Memory read failed");
}

  const rows = await response.json();

  if (!rows.length) return [];

  try {
    return JSON.parse(rows[0].memory_value);
  } catch {
    return [];
  }
}

async function saveMemory(messages) {
  const url = `${SUPABASE_URL}/rest/v1/saadi_memory?on_conflict=user_id,memory_key`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal"
    },
    body: JSON.stringify({
      user_id: USER_ID,
      memory_key: "conversation",
      memory_value: JSON.stringify(messages.slice(-50))
    })
  });

  if (!response.ok) throw new Error("Memory save failed");
}

app.post("/api/chat", async (req, res) => {
  try {
    const { message } = req.body;

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ error: "Please enter a message." });
    }

    if (!process.env.GROQ_API_KEY) {
      return res.status(500).json({ error: "AI key is not configured." });
    }

    if (!SUPABASE_URL || !SUPABASE_KEY) {
      return res.status(500).json({ error: "Memory database is not configured." });
    }

    const history = await getMemory();

    const messages = [
      { role: "system", content: SYSTEM_PROMPT },
      ...history,
      { role: "user", content: message.trim() }
    ];

    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`
        },
        body: JSON.stringify({
          model: "openai/gpt-oss-120b",
          messages
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error: data.error?.message || "AI service error."
      });
    }

    const reply = data.choices?.[0]?.message?.content;

    if (!reply) {
      return res.status(502).json({ error: "AI returned an empty response." });
    }

    messages.push({ role: "assistant", content: reply });
    await saveMemory(messages);

    res.json({ reply });

  } catch (error) {
    console.error("Chat error:", error.message);
    res.status(500).json({
      error: "Chat or memory service failed. Please try again."
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`SAADI AI running on port ${PORT}`);
});