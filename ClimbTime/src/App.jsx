import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import climbImage from './images/climb-so-ill.png'

const DEFAULT_SETUP_INPUT = '1:00'
const DEFAULT_CLIMB_INPUT = '4:00'

const STATUS = {
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
  STOPPED: 'stopped',
  FINISHED: 'finished',
}

const PHASE = {
  SETUP: 'setup',
  CLIMB: 'climb',
}

function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function parseDurationInput(value) {
  const parts = value.trim().split(':')
  if (parts.length !== 2) {
    return null
  }

  const minutes = Number(parts[0])
  const seconds = Number(parts[1])

  if (
    !Number.isInteger(minutes) ||
    !Number.isInteger(seconds) ||
    minutes < 0 ||
    seconds < 0 ||
    seconds > 59
  ) {
    return null
  }

  return minutes * 60 + seconds
}

function progressPercent(remaining, total) {
  if (total <= 0) {
    return 0
  }

  return ((total - remaining) / total) * 100
}

function App() {
  const [setupInput, setSetupInput] = useState(DEFAULT_SETUP_INPUT)
  const [climbInput, setClimbInput] = useState(DEFAULT_CLIMB_INPUT)
  const [status, setStatus] = useState(STATUS.IDLE)
  const [phase, setPhase] = useState(PHASE.SETUP)
  const [remainingSeconds, setRemainingSeconds] = useState(parseDurationInput(DEFAULT_SETUP_INPUT) ?? 0)
  const [setupTransitionFlash, setSetupTransitionFlash] = useState(false)
  const audioContextRef = useRef(null)

  const setupSeconds = parseDurationInput(setupInput)
  const climbSeconds = parseDurationInput(climbInput)
  const hasValidInputs = setupSeconds !== null && climbSeconds !== null

  const initAudioContext = () => {
    if (typeof window === 'undefined') {
      return null
    }

    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (!AudioContextClass) {
      return null
    }

    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContextClass()
    }

    if (audioContextRef.current.state === 'suspended') {
      void audioContextRef.current.resume()
    }

    return audioContextRef.current
  }

  const playBeep = (frequency, durationMs) => {
    const audioContext = initAudioContext()
    if (!audioContext) {
      return
    }

    const oscillator = audioContext.createOscillator()
    const gainNode = audioContext.createGain()
    const now = audioContext.currentTime
    const duration = durationMs / 1000

    oscillator.type = 'triangle'
    oscillator.frequency.setValueAtTime(frequency, now)

    gainNode.gain.setValueAtTime(0.0001, now)
    gainNode.gain.exponentialRampToValueAtTime(0.14, now + 0.015)
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + duration)

    oscillator.connect(gainNode)
    gainNode.connect(audioContext.destination)

    oscillator.start(now)
    oscillator.stop(now + duration + 0.02)
  }

  const playHorn = () => {
    const audioContext = initAudioContext()
    if (!audioContext) {
      return
    }

    const now = audioContext.currentTime
    const duration = 0.42
    const carrier = audioContext.createOscillator()
    const overtone = audioContext.createOscillator()
    const wobble = audioContext.createOscillator()
    const mainGain = audioContext.createGain()
    const wobbleGain = audioContext.createGain()

    carrier.type = 'triangle'
    overtone.type = 'sine'
    wobble.type = 'sine'

    carrier.frequency.setValueAtTime(280, now)
    carrier.frequency.linearRampToValueAtTime(250, now + duration)
    overtone.frequency.setValueAtTime(360, now)
    overtone.frequency.linearRampToValueAtTime(310, now + duration)
    wobble.frequency.setValueAtTime(5.5, now)

    mainGain.gain.setValueAtTime(0.0001, now)
    mainGain.gain.exponentialRampToValueAtTime(0.14, now + 0.03)
    mainGain.gain.exponentialRampToValueAtTime(0.0001, now + duration)

    wobbleGain.gain.setValueAtTime(10, now)

    wobble.connect(wobbleGain)
    wobbleGain.connect(carrier.frequency)

    carrier.connect(mainGain)
    overtone.connect(mainGain)
    mainGain.connect(audioContext.destination)

    carrier.start(now)
    overtone.start(now)
    wobble.start(now)

    carrier.stop(now + duration + 0.03)
    overtone.stop(now + duration + 0.03)
    wobble.stop(now + duration + 0.03)
  }

  useEffect(() => {
    return () => {
      if (audioContextRef.current) {
        void audioContextRef.current.close()
      }
    }
  }, [])

  useEffect(() => {
    if (!setupTransitionFlash) {
      return undefined
    }

    const timeoutId = window.setTimeout(() => {
      setSetupTransitionFlash(false)
    }, 1000)

    return () => window.clearTimeout(timeoutId)
  }, [setupTransitionFlash])

  useEffect(() => {
    if (status !== STATUS.RUNNING) {
      return undefined
    }

    const intervalId = window.setInterval(() => {
      setRemainingSeconds((current) => {
        if (phase === PHASE.SETUP && current <= 4 && current >= 1) {
          playBeep(700, 120)
        }

        if (current > 1) {
          return current - 1
        }

        if (phase === PHASE.SETUP) {
          playBeep(1150, 180)
          setPhase(PHASE.CLIMB)
          return climbSeconds ?? 0
        }

        playHorn()

        setSetupTransitionFlash(true)

        if ((setupSeconds ?? 0) > 0) {
          setPhase(PHASE.SETUP)
          return setupSeconds ?? 0
        }

        setPhase(PHASE.CLIMB)
        return climbSeconds ?? 0
      })
    }, 1000)

    return () => window.clearInterval(intervalId)
  }, [status, phase, setupSeconds, climbSeconds])

  useEffect(() => {
    if (status !== STATUS.IDLE) {
      return
    }

    if (!hasValidInputs) {
      setRemainingSeconds(0)
      return
    }

    const nextSeconds = phase === PHASE.SETUP ? setupSeconds : climbSeconds
    setRemainingSeconds(nextSeconds ?? 0)
  }, [setupSeconds, climbSeconds, hasValidInputs, phase, status])

  const currentPhaseTotal = phase === PHASE.SETUP ? (setupSeconds ?? 0) : (climbSeconds ?? 0)

  const phaseLabel = useMemo(() => {
    if (status === STATUS.FINISHED) {
      return 'Completed'
    }

    if (status === STATUS.STOPPED) {
      return 'Stopped'
    }

    return phase === PHASE.SETUP ? 'Setup' : 'Climb'
  }, [phase, status])

  const screenMode = useMemo(() => {
    if (setupTransitionFlash) {
      return 'ended'
    }

    if (status === STATUS.FINISHED) {
      return 'ended'
    }

    if ((status === STATUS.RUNNING || status === STATUS.PAUSED) && phase === PHASE.SETUP) {
      return 'setup'
    }

    if ((status === STATUS.RUNNING || status === STATUS.PAUSED) && phase === PHASE.CLIMB) {
      return 'climb'
    }

    return 'idle'
  }, [phase, status, setupTransitionFlash])

  const isLargeCountdown = status !== STATUS.IDLE
  const hasStarted = status !== STATUS.IDLE

  const handleStart = () => {
    if (!hasValidInputs) {
      return
    }

    if (setupSeconds === 0 && climbSeconds === 0) {
      return
    }

    initAudioContext()

    const nextPhase = (setupSeconds ?? 0) > 0 ? PHASE.SETUP : PHASE.CLIMB
    const nextRemainingSeconds = nextPhase === PHASE.SETUP ? setupSeconds : climbSeconds

    setPhase(nextPhase)
    setRemainingSeconds(nextRemainingSeconds ?? 0)
    setStatus(STATUS.RUNNING)
  }

  const handlePause = () => {
    if (status !== STATUS.RUNNING) {
      return
    }

    setStatus(STATUS.PAUSED)
  }

  const handleResume = () => {
    if (status !== STATUS.PAUSED) {
      return
    }

    setStatus(STATUS.RUNNING)
  }

  const handleStop = () => {
    if (status !== STATUS.RUNNING && status !== STATUS.PAUSED) {
      return
    }

    setStatus(STATUS.STOPPED)
    setSetupTransitionFlash(false)
    setRemainingSeconds(0)
  }

  const handleReset = () => {
    setStatus(STATUS.IDLE)
    setSetupTransitionFlash(false)
    const nextPhase = (setupSeconds ?? 0) > 0 ? PHASE.SETUP : PHASE.CLIMB
    setPhase(nextPhase)

    if (!hasValidInputs) {
      setRemainingSeconds(0)
      return
    }

    const nextRemainingSeconds = nextPhase === PHASE.SETUP ? setupSeconds : climbSeconds
    setRemainingSeconds(nextRemainingSeconds ?? 0)
  }

  const canStart =
    (status === STATUS.IDLE || status === STATUS.STOPPED || status === STATUS.FINISHED) &&
    hasValidInputs
  const canPause = status === STATUS.RUNNING
  const canResume = status === STATUS.PAUSED
  const canStop = status === STATUS.RUNNING || status === STATUS.PAUSED

  return (
    <main className={`app-shell screen-${screenMode} ${hasStarted ? 'timer-active' : ''}`}>
      <section
        className={`timer-card ${hasStarted ? 'timer-live' : ''}`}
        aria-label="Climbing competition timer"
      >
        <div className="timer-brand" aria-hidden="true">
          <img
            className={`timer-logo ${status === STATUS.RUNNING ? 'timer-logo-active' : ''}`}
            src={climbImage}
            alt=""
          />
        </div>

        <header className="timer-header">
          <h1>Climb Timer</h1>
        </header>

        <div className={`display-wrap ${hasStarted ? 'live-display' : ''}`}>
          <p className={`time ${isLargeCountdown ? 'countdown-large' : ''}`} aria-live="polite">
            {formatTime(remainingSeconds)}
          </p>
          <div className="progress-track" role="presentation">
            <div
              className="progress-fill"
              style={{ width: `${progressPercent(remainingSeconds, currentPhaseTotal)}%` }}
            />
          </div>
        </div>

        <footer className={`options-footer ${hasStarted ? 'dock-footer' : ''}`}>
          <section className="settings" aria-label="Timer settings">
            <label className="field" htmlFor="setup-time">
              Setup time (mm:ss)
              <input
                id="setup-time"
                type="text"
                inputMode="numeric"
                placeholder="1:30"
                value={setupInput}
                onChange={(event) => setSetupInput(event.target.value)}
                disabled={status === STATUS.RUNNING || status === STATUS.PAUSED}
              />
            </label>
            <label className="field" htmlFor="climb-time">
              Climb time (mm:ss)
              <input
                id="climb-time"
                type="text"
                inputMode="numeric"
                placeholder="5:00"
                value={climbInput}
                onChange={(event) => setClimbInput(event.target.value)}
                disabled={status === STATUS.RUNNING || status === STATUS.PAUSED}
              />
            </label>
          </section>

          <section className="controls" aria-label="Timer controls">
            <button type="button" onClick={handleStart} disabled={!canStart}>
              Start
            </button>
            <button type="button" onClick={handlePause} disabled={!canPause}>
              Pause
            </button>
            <button type="button" onClick={handleResume} disabled={!canResume}>
              Resume
            </button>
            <button type="button" onClick={handleStop} disabled={!canStop}>
              Stop
            </button>
            <button type="button" className="secondary" onClick={handleReset}>
              Reset
            </button>
          </section>

          <div className="footer-meta">
            <p className="footer-phase">Phase: {phaseLabel}</p>
          </div>
        </footer>
      </section>
    </main>
  )
}

export default App
