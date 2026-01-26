# Gemini Live Audio Translation Prototype - Developer Context

This project is a real-time audio translation prototype powered by Google's **Gemini Multimodal Live API**. It enables low-latency, bidirectional speech translation between English and Chinese.

## Project Overview

The application follows a client-server architecture:
- **Frontend (Client)**: A React-based web application that captures microphone audio using the Web Audio API and plays back translated audio received from the server.
- **Backend (Server)**: A Node.js proxy server that manages WebSocket connections with the client and establishes a secure, authenticated connection to the Vertex AI Multimodal Live API.

### Core Technologies
- **Frontend**: React, TypeScript, Vite, Lucide React (icons).
- **Backend**: Node.js, Express, `ws` (WebSockets), `google-auth-library`.
- **AI Service**: Vertex AI Multimodal Live API (Model: `gemini-live-2.5-flash-native-audio`).

## Project Structure

- `client/`: React frontend.
    - `src/App.tsx`: Main UI components and state management.
    - `src/hooks/useAudioStream.ts`: Custom hook for Web Audio API management and WebSocket communication.
    - `src/lib/audioUtils.ts`: Utilities for PCM conversion and base64 encoding.
    - `public/audio-processor.js`: `AudioWorkletProcessor` for high-performance audio capture.
- `server/`: Node.js backend.
    - `src/index.ts`: WebSocket server logic, Vertex AI authentication, and API proxying.

## Building and Running

### Prerequisites
- Node.js (v18+)
- Google Cloud Project with Vertex AI API enabled.
- Application Default Credentials (ADC) or service account key configured on the server.

### Server Setup
1. Navigate to `server/`.
2. Install dependencies: `npm install`.
3. Create a `.env` file:
   ```env
   GCLOUD_PROJECT=your-project-id
   GCLOUD_LOCATION=us-central1
   ALLOWED_ORIGIN=http://localhost:5173
   ```
4. Start development server: `npm run dev` (Runs on `http://localhost:3000`).

### Client Setup
1. Navigate to `client/`.
2. Install dependencies: `npm install`.
3. Start development server: `npm run dev` (Runs on `http://localhost:5173`).

## Development Conventions

### Audio Specifications
- **Input**: 16kHz Mono PCM (16-bit). Capturing is done via `AudioWorklet` to ensure low latency.
- **Output**: 24kHz Mono PCM (16-bit). Received chunks are scheduled for gapless playback using `AudioContext.createBufferSource`.

### Communication Flow
1. Client connects to Server via WebSocket.
2. Server connects to Vertex AI using a Bearer token.
3. Server sends a `setup` message to Gemini with system instructions for translation.
4. Client sends audio chunks as base64-encoded strings within a `realtimeInput` JSON object.
5. Server proxies these to Gemini as `realtime_input`.
6. Gemini sends back JSON responses containing `serverContent` with audio data.
7. Server proxies these back to the client.

### Adding Features
- **UI Changes**: Modify `client/src/App.tsx`.
- **Audio Logic**: Update `client/src/hooks/useAudioStream.ts` or `client/public/audio-processor.js`.
- **Gemini Config**: Adjust `systemInstruction` or `generationConfig` in `server/src/index.ts`.
