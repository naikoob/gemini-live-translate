import { useState, useEffect } from 'react'
import { Mic, MicOff, Radio, StopCircle } from 'lucide-react'
import { useAudioStream } from './hooks/useAudioStream'
import './App.css'

function App() {
  const { isConnected, isPlaying, connect, disconnect, startAudio, stopAudio } = useAudioStream();

  const handleToggleConnection = () => {
    if (isConnected) {
      disconnect();
    } else {
      connect();
    }
  };

  const handleToggleRecord = async () => {
    if (isPlaying) {
      stopAudio();
    } else {
      await startAudio();
    }
  };

  return (
    <div className="app-container">
      <div className="status-bar">
        <div className={`status-indicator ${isConnected ? 'connected' : 'disconnected'}`}>
          {isConnected ? 'Connected to Server' : 'Disconnected'}
        </div>
      </div>

      <div className="main-controls">
        <h1>Gemini Live Translator</h1>
        <p className="description">
          Speak in English or Chinese. I will translate for you.
        </p>

        <div className="controls">
          <button 
            className={`control-btn ${isConnected ? 'active' : ''}`}
            onClick={handleToggleConnection}
          >
            {isConnected ? 'Disconnect' : 'Connect'}
          </button>

          <button 
            className={`record-btn ${isPlaying ? 'recording' : ''}`}
            onClick={handleToggleRecord}
            disabled={!isConnected}
          >
            {isPlaying ? <MicOff size={32} /> : <Mic size={32} />}
          </button>
        </div>
        
        {isPlaying && (
            <div className="visualizer">
                <div className="pulse-ring"></div>
                <p>Listening...</p>
            </div>
        )}
      </div>
    </div>
  )
}

export default App
