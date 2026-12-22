
const express = require("express");
const app = express();

app.use(express.json());

const PORT = process.env.PORT || 3000;

// Add Roblox audio assets that your experience is permitted to use.
const songs = [
  {
    title: "Example Song",
    artist: "Example Artist",
    audioId: "0000000000"
  }
];

app.get("/", (req, res) => {
  res.send("Roblox Music API is running.");
});

app.get("/search", (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();

  if (!q) {
    return res.json({ results: [] });
  }

  const results = songs.filter(song =>
    `${song.title} ${song.artist}`.toLowerCase().includes(q)
  );

  res.json({ results });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Music API running on port ${PORT}`);
});
