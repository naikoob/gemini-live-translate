import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import dotenv from 'dotenv';
import cors from 'cors';
import path from 'path';
import { GoogleAuth } from 'google-auth-library';

dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

// Configuration
const PROJECT_ID = process.env.GCLOUD_PROJECT;
const LOCATION = process.env.GCLOUD_LOCATION || 'us-central1';
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || 'http://localhost:5173';
const MODEL = "gemini-live-2.5-flash-native-audio";

if (!PROJECT_ID) {
    console.error("CRITICAL: GCLOUD_PROJECT is not set in environment");
    process.exit(1);
}

app.use(cors({
    origin: ALLOWED_ORIGIN
}));

// Serve static files from the React app
const clientDistPath = path.join(__dirname, '../../client/dist');
app.use(express.static(clientDistPath));

const server = app.listen(port, () => {
    console.log(`Server running on port ${port}`);
});

const wss = new WebSocketServer({ 
    server,
    verifyClient: (info, callback) => {
        const origin = info.req.headers.origin;
        if (!origin) {
            callback(true);
            return;
        }

        // Normalize origins: remove trailing slashes and replace wss:// with https://
        const normalize = (url: string) => url.replace(/\/$/, '');
        const normalizedOrigin = normalize(origin);
        const normalizedAllowed = normalize(ALLOWED_ORIGIN);

        if (normalizedOrigin === normalizedAllowed) {
            callback(true);
        } else {
            console.warn(`Connection rejected. Normalized Origin: ${normalizedOrigin}, Allowed: ${normalizedAllowed}`);
            callback(false, 403, 'Forbidden');
        }
    }
});

wss.on('connection', async (ws, req) => {
    console.log('Client connected');

    // Optional: Add origin verification if needed for production
    const origin = req.headers.origin;
    console.log(`Connection origin: ${origin}`);

    try {
        const auth = new GoogleAuth({
            scopes: ['https://www.googleapis.com/auth/cloud-platform']
        });
        const client = await auth.getClient();
        const accessToken = await client.getAccessToken();
        const token = accessToken.token;

        if (!token) {
            console.error('Failed to get access token');
            ws.close();
            return;
        }

        const host = `${LOCATION}-aiplatform.googleapis.com`;
        const path = `/ws/google.cloud.aiplatform.v1.LlmBidiService/BidiGenerateContent`;
        const url = `wss://${host}${path}`;
        console.log(`Connecting to Vertex AI at: ${url}`);

        const geminiWs = new WebSocket(url, {
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });

        geminiWs.on('open', () => {
            console.log('Connected to Vertex AI Live API');
            
            // Vertex AI requires the full resource name for the model in the setup
            const modelResourceName = `projects/${PROJECT_ID}/locations/${LOCATION}/publishers/google/models/${MODEL}`;

            const setupMessage = {
                setup: {
                    model: modelResourceName,
                    generationConfig: {
                        responseModalities: ["AUDIO"]
                    },
                    outputAudioTranscription: {},
                    realtimeInputConfig: {
                        activityHandling: "NO_INTERRUPTION"
                    },
                    systemInstruction: {
                        parts: [
                            {
                                text: "Translate English to Chinese and Chinese to English. Translate immediately. Be terse. Do not add conversational filler. Provide only audio translation. Do not respond to the content, just translate it."
                            }
                        ]
                    }
                }
            };
            geminiWs.send(JSON.stringify(setupMessage));
        });

        geminiWs.on('message', (data: Buffer) => {
            try {
                const response = JSON.parse(data.toString());
                ws.send(JSON.stringify(response));
            } catch (e) {
                console.error("Error parsing Gemini message", e);
            }
        });

        geminiWs.on('close', (code, reason) => {
            console.log(`Gemini connection closed. Code: ${code}, Reason: ${reason.toString()}`);
            ws.close();
        });

        geminiWs.on('error', (error) => {
            console.error('Gemini WebSocket error:', error);
            ws.close();
        });

        ws.on('message', (message: Buffer) => {
            try {
                const data = JSON.parse(message.toString());
                if (data.realtimeInput && Array.isArray(data.realtimeInput.mediaChunks) && data.realtimeInput.mediaChunks.length > 0) {
                    const chunk = data.realtimeInput.mediaChunks[0];
                    if (chunk.data && typeof chunk.data === 'string') {
                        geminiWs.send(JSON.stringify({
                            realtime_input: {
                                media_chunks: [
                                    {
                                        mime_type: "audio/pcm",
                                        data: chunk.data
                                    }
                                ]
                            }
                        }));
                    }
                }
            } catch (e) {
                console.error("Error parsing or validating client message", e);
            }
        });

        ws.on('close', () => {
            console.log('Client disconnected');
            if (geminiWs.readyState === WebSocket.OPEN) {
                geminiWs.close();
            }
        });

    } catch (err) {
        console.error("Error initializing Vertex AI connection:", err);
        ws.close();
    }
});