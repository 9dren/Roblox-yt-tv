const express = require('express');
const { exec } = require('child_process');
const ffmpeg = require('fluent-ffmpeg');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const WIDTH = 160;
const HEIGHT = 90;
const FPS = 10;

let currentFrames = [];
let isProcessing = false;

app.get('/', (req, res) => {
    res.send('Roblox YouTube TV Bridge is Online!');
});

app.get('/play', (req, res) => {
    const query = req.query.q;
    if (!query) return res.status(400).send('Missing query');
    if (isProcessing) return res.status(429).send('Busy loading another video');

    isProcessing = true;
    currentFrames = [];
    const outDir = path.join(__dirname, 'frames');
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir);
    fs.readdirSync(outDir).forEach(f => fs.unlinkSync(path.join(outDir, f)));

    const target = query.startsWith('http') ? query : `ytsearch1:${query}`;
    const videoFile = path.join(__dirname, 'temp.mp4');
    if (fs.existsSync(videoFile)) fs.unlinkSync(videoFile);

    const cmd = `yt-dlp -f "best[height<=240][ext=mp4]" --match-filter "duration <= 180" -o "${videoFile}" "${target}"`;

    exec(cmd, (err) => {
        if (err || !fs.existsSync(videoFile)) {
            isProcessing = false;
            return res.status(500).send('Video not found or too long');
        }

        ffmpeg(videoFile)
            .outputOptions([
                `-vf scale=${WIDTH}:${HEIGHT}`,
                `-r ${FPS}`,
                '-pix_fmt rgba',
                '-f rawvideo'
            ])
            .save(path.join(outDir, 'frame_%04d.raw'))
            .on('end', () => {
                const files = fs.readdirSync(outDir).sort();
                currentFrames = files.map(f => fs.readFileSync(path.join(outDir, f)));
                isProcessing = false;
                res.json({ status: 'ready', totalFrames: currentFrames.length, fps: FPS });
            })
            .on('error', () => {
                isProcessing = false;
                res.status(500).send('FFmpeg error');
            });
    });
});

app.get('/frame/:index', (req, res) => {
    const idx = parseInt(req.params.index, 10);
    if (!currentFrames[idx]) return res.status(404).send('No frame');
    res.send(currentFrames[idx].toString('base64'));
});

app.listen(PORT, () => console.log(`YouTube-to-Roblox bridge running on port ${PORT}`));
