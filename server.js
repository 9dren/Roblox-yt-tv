
const express = require('express');
const { spawn } = require('child_process');
const ffmpeg = require('fluent-ffmpeg');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const WIDTH = 160;
const HEIGHT = 90;
const FPS = 10;
const MAX_DURATION = 180;
const MAX_FRAMES = MAX_DURATION * FPS;

let currentFrames = [];
let isProcessing = false;

app.get('/', (_req, res) => {
    res.send('Roblox YouTube TV Bridge is Online!');
});

app.get('/play', (req, res) => {
    const query = String(req.query.q || '').trim();

    if (!query) return res.status(400).send('Missing query');
    if (query.length > 500) return res.status(400).send('Search too long');
    if (isProcessing) return res.status(429).send('Busy');

    isProcessing = true;
    currentFrames = [];

    let finished = false;
    const finish = () => {
        if (!finished) {
            finished = true;
            isProcessing = false;
        }
    };

    const outDir = path.join(__dirname, 'frames');
    const videoFile = path.join(__dirname, 'temp.mp4');

    try {
        fs.mkdirSync(outDir, { recursive: true });
        for (const file of fs.readdirSync(outDir)) {
            fs.rmSync(path.join(outDir, file), { force: true });
        }
        fs.rmSync(videoFile, { force: true });
    } catch (error) {
        finish();
        return res.status(500).send('Storage error');
    }

    const target = /^https?:\/\//i.test(query)
        ? query
        : `ytsearch1:${query}`;

    const args = [
        '--no-playlist',
        '--no-warnings',
        '--no-progress',
        '--js-runtimes', 'node',
        '--extractor-args',
        'youtubepot-bgutilscript:server_home=/opt/bgutil-ytdlp-pot-provider/server',
        '--match-filter', `duration <= ${MAX_DURATION}`,
        '-f', 'best[height<=240][ext=mp4]/best[height<=240]',
        '--merge-output-format', 'mp4',
        '-o', videoFile,
        target
    ];

    const downloader = spawn('yt-dlp', args, {
        stdio: ['ignore', 'ignore', 'pipe']
    });

    let errorLog = '';

    downloader.stderr.on('data', chunk => {
        errorLog += chunk.toString();
        if (errorLog.length > 12000) {
            errorLog = errorLog.slice(-12000);
        }
    });

    const timeout = setTimeout(() => downloader.kill('SIGKILL'), 120000);

    downloader.on('error', error => {
        clearTimeout(timeout);
        finish();
        console.error('Downloader error:', error);
        if (!res.headersSent) res.status(500).send('Downloader failed');
    });

    downloader.on('close', code => {
        clearTimeout(timeout);
        if (finished) return;

        if (code !== 0 || !fs.existsSync(videoFile)) {
            finish();
            console.error('yt-dlp failed:', errorLog);
            if (!res.headersSent) {
                res.status(502).send(
                    'Could not retrieve video. Check Render logs.'
                );
            }
            return;
        }

        ffmpeg(videoFile)
            .outputOptions([
                '-vf', `scale=${WIDTH}:${HEIGHT}`,
                '-r', String(FPS),
                '-frames:v', String(MAX_FRAMES),
                '-pix_fmt', 'rgba',
                '-f', 'image2'
            ])
            .output(path.join(outDir, 'frame_%04d.raw'))
            .on('end', () => {
                try {
                    const files = fs.readdirSync(outDir)
                        .filter(file => file.endsWith('.raw'))
                        .sort();

                    currentFrames = files.map(file =>
                        fs.readFileSync(path.join(outDir, file))
                    );

                    finish();

                    if (!currentFrames.length) {
                        return res.status(502).send('No frames generated');
                    }

                    res.json({
                        status: 'ready',
                        totalFrames: currentFrames.length,
                        fps: FPS
                    });
                } catch (error) {
                    finish();
                    if (!res.headersSent) {
                        res.status(500).send('Frame reading failed');
                    }
                }
            })
            .on('error', error => {
                finish();
                console.error('FFmpeg error:', error);
                if (!res.headersSent) {
                    res.status(500).send('Video conversion failed');
                }
            })
            .run();
    });
});

app.get('/frame/:index', (req, res) => {
    const index = Number.parseInt(req.params.index, 10);

    if (!Number.isInteger(index) || index < 0 || !currentFrames[index]) {
        return res.status(404).send('No frame');
    }

    res.type('text/plain').send(
        currentFrames[index].toString('base64')
    );
});

app.listen(PORT, () => {
    console.log(`YouTube TV Bridge running on port ${PORT}`);
});
