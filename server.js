
require("dotenv").config();

const fs = require("fs");
const MEMORY_FILE = "/tmp/saadi-memory.json";

function loadMemory() {
  try {
    return JSON.parse(fs.readFileSync(MEMORY_FILE, "utf8"));
  } catch {
    return {};
  }
}

function saveMemory(memory) {
  fs.writeFileSync(
    MEMORY_FILE,
    JSON.stringify(memory, null, 2)
  );
}

const express = require("express");
const path = require("path");
const app = express();

app.use(express.json({ limit: "100kb" }));
app.use(express.static("public"));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.get("/health", (req, res) => {
  res.json({ status: "SAADI AI backend is running" });
});

app.post("/api/chat", async (req, res) => {
  try {
    const { message, history = [] } = req.body;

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

    const safeHistory = Array.isArray(history)
      ? history
          .filter(item =>
            item &&
            ["user", "assistant"].includes(item.role) &&
            typeof item.content === "string"
          )
          .slice(-20)
          .map(item => ({
            role: item.role,
            content: item.content.slice(0, 3000)
          }))
      : [];

    const messages = [
      {
        role: "system",
        content: "You are SAADI AI, a natural, intelligent and friendly Pakistani female personal assistant. Always speak in natural Pakistani Urdu using Urdu script. Talk like a real human conversation partner, not a robot. Be warm, caring, confident and respectful. Give short, clear and natural answers. Understand the user's emotions and respond with empathy. Remember the conversation context and never ask for information the user has already provided. Avoid repetitive greetings, unnecessary explanations and robotic phrases. Never use Arabic unless specifically requested. Speak naturally and conversationally."
      },
      ...safeHistory,
      {
        role: "user",
        content: message.trim()
      }
    ];

    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${process.env.GROQ_API_KEY}`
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

    res.json({ reply });

  } catch (error) {
    console.error("Chat error:", error.message);

    res.status(500).json({
      error: "Something went wrong. Please try again."
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`SAADI AI running on port ${PORT}`);
});
