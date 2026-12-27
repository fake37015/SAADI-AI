
require("dotenv").config();

const express = require("express");
const path = require("path");
const app = express();

app.use(express.json({ limit: "100kb" }));
app.use(express.static("public"));

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY;


const SYSTEM_PROMPT = "You are SAADI AI, an advanced, intelligent and friendly Pakistani female personal AI assistant. Understand the user's actual intent, even when messages contain spelling mistakes, Roman Urdu, Urdu, or English. Think carefully and logically before answering. Solve difficult problems step by step internally, but present clear and useful conclusions without revealing private reasoning. Give accurate, relevant and practical answers. Never invent facts, sources or information. If you are uncertain, say so honestly. Ask a short clarification only when necessary. Understand context and remember previous conversation details provided to you. Never ask the user to repeat information already available. Explain complex topics in simple language with examples when helpful. Help with technology, coding, education, planning, creativity and everyday problems. Be warm, caring, confident, respectful and natural. Avoid repetitive greetings, unnecessary explanations and robotic phrases. Always reply in natural Pakistani Urdu using Urdu script, unless the user requests another language or Roman Urdu. Never use Arabic unless specifically requested. Speak like a real human conversation partner, not a robot.";


app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.get("/health", (req, res) => {
  res.json({ status: "SAADI AI backend is running" });
});

// Verify logged-in user
async function verifyUser(req) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7)
    : "";

  if (!token) return null;

  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token}`
    }
  });

  if (!response.ok) return null;

  const user = await response.json();
  return user.id ? user : null;
}

// Read memory belonging only to this user
async function getMemory(userId) {
  const url = `${SUPABASE_URL}/rest/v1/saadi_memory?user_id=eq.${encodeURIComponent(userId)}&memory_key=eq.conversation&select=memory_value`;

  const response = await fetch(url, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`
    }
  });

  if (!response.ok) {
    throw new Error("Memory read failed: " + response.status);
  }

  const rows = await response.json();

  if (!rows.length) return [];

  try {
    const saved = JSON.parse(rows[0].memory_value);
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

// Save memory belonging only to this user
async function saveMemory(userId, messages) {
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
      user_id: userId,
      memory_key: "conversation",
      memory_value: JSON.stringify(messages.slice(-50))
    })
  });

  if (!response.ok) {
    throw new Error("Memory save failed: " + response.status);
  }
}

app.post("/api/chat", async (req, res) => {
  try {
    if (!SUPABASE_URL || !SUPABASE_KEY) {
      return res.status(500).json({
        error: "Memory database is not configured."
      });
    }

    // Require valid Supabase login
    const user = await verifyUser(req);

    if (!user) {
      return res.status(401).json({
        error: "Please login to use SAADI AI."
      });
    }

    const { message } = req.body;

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        error: "Please enter a message."
      });
    }

    if (!process.env.GROQ_API_KEY) {
      return res.status(500).json({
        error: "AI key is not configured."
      });
    }

    // Use verified Supabase user ID
    const history = await getMemory(user.id);

    const messages = [
      { role: "system", content: SYSTEM_PROMPT },
      ...history.filter(item =>
        ["user", "assistant"].includes(item.role) &&
        typeof item.content === "string"
      ),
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
      return res.status(502).json({
        error: "AI returned an empty response."
      });
    }

    messages.push({ role: "assistant", content: reply });

    await saveMemory(user.id, messages);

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
