import { StrictMode, useEffect, useState, type SubmitEvent } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'

const examplePrompt = 'A solitary lighthouse on a rugged coastal cliff at twilight, deep teal water and sea mist, cinematic 35mm photography'
const sizes = [
  { label: 'Draft', width: 256, height: 256 },
  { label: 'Square', width: 768, height: 768 },
  { label: 'Landscape', width: 1024, height: 576 },
  { label: 'Portrait', width: 576, height: 1024 },
  { label: 'Large square', width: 1024, height: 1024 },
]

type Result = { url: string; prompt: string; width: number; height: number; steps: number }

function App() {
  const [prompt, setPrompt] = useState('')
  const [sizeIndex, setSizeIndex] = useState(1)
  const [steps, setSteps] = useState(20)
  const [seed, setSeed] = useState('')
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState('')
  const pending = startedAt !== null

  useEffect(() => {
    if (startedAt === null) return
    const started = startedAt
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [startedAt])

  useEffect(() => {
    if (!result) return
    return () => URL.revokeObjectURL(result.url)
  }, [result])

  async function generate(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    const text = prompt.trim()
    if (!text) {
      setError('Enter a prompt to generate an image.')
      return
    }
    setError('')
    setElapsed(0)
    setStartedAt(Date.now())

    const { width, height } = sizes[sizeIndex]
    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: text, width, height, steps, seed: seed.trim() || null }),
      })
      const contentType = response.headers.get('Content-Type') ?? ''
      if (contentType.startsWith('application/json')) {
        const data = await response.json() as { error: string }
        throw new Error(data.error)
      }
      if (!response.ok || !contentType.startsWith('image/png')) {
        throw new Error('The image server did not return a PNG. Check that image-gen-web is running.')
      }
      setResult({ url: URL.createObjectURL(await response.blob()), prompt: text, width, height, steps })
    } catch (failure) {
      setError(failure instanceof TypeError ? 'Could not reach the image server. Check that image-gen-web is running.' :
        failure instanceof Error ? failure.message : 'Image generation failed.')
    } finally {
      setStartedAt(null)
    }
  }

  return (
    <>
      <header className="site-header">
        <div className="shell header-content">
          <div className="wordmark"><span className="brand-icon" aria-hidden="true">✦</span>Image Studio</div>
          <span className="model"><span className="model-dot" aria-hidden="true" /> SDXL Base</span>
        </div>
      </header>

      <main className="shell">
        <div className="page-heading">
          <h1>Text to image</h1>
          <p>Generate images with Stable Diffusion XL on this machine.</p>
        </div>

        <div className="workspace">
          <form className="panel controls" onSubmit={generate}>
            <div className="prompt-heading">
              <label htmlFor="prompt">Prompt</label>
              <button type="button" className="text-button" onClick={() => { setPrompt(examplePrompt); setError('') }}>Use example</button>
            </div>
            <textarea
              id="prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="Describe the image you want to make…"
              maxLength={2000}
              rows={5}
              required
            />

            <div className="settings">
              <div className="field">
                <label htmlFor="size">Image size</label>
                <div className="select-wrap">
                  <select id="size" value={sizeIndex} onChange={(event) => setSizeIndex(Number(event.target.value))}>
                    {sizes.map(({ label, width, height }, index) => (
                      <option key={label} value={index}>{label} · {width} × {height}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field steps">
                <div className="label-row">
                  <label htmlFor="steps">Inference steps</label>
                  <output htmlFor="steps">{steps}</output>
                </div>
                <input id="steps" type="range" min="2" max="50" value={steps} onChange={(event) => setSteps(Number(event.target.value))} />
              </div>

              <div className="field">
                <label htmlFor="seed">Seed <span className="optional">optional</span></label>
                <input id="seed" type="text" inputMode="numeric" pattern="[0-9]{1,20}" maxLength={20} value={seed} onChange={(event) => setSeed(event.target.value)} placeholder="Random" />
              </div>
            </div>

            <button className="generate" type="submit" disabled={pending}>
              {pending ? <span className="spinner" aria-hidden="true" /> : <span aria-hidden="true">✦</span>}
              {pending ? 'Generating…' : 'Generate image'}
            </button>
            {error && <p className="error" role="alert">{error}</p>}
          </form>

          <section className="panel preview" aria-labelledby="preview-heading">
            <div className="preview-header">
              <h2 id="preview-heading">Preview</h2>
              {result ? <a className="download" href={result.url} download="image-studio.png">Download PNG</a> :
                <button className="download" disabled type="button">Download PNG</button>}
            </div>
            <div className={`canvas${pending ? ' canvas-pending' : ''}`}>
              {result ? <img className="result-image" src={result.url} alt={result.prompt} /> :
                <img className="example-image" src="/preview.webp" alt="Example image of a lighthouse on a misty coastal cliff" />}
              {pending && <div className="progress">
                <span className="spinner" aria-hidden="true" />
                <strong role="status">Generating image</strong>
                <span aria-hidden="true">{elapsed}s elapsed</span>
                {!result && <span>The first run may need to download model weights.</span>}
              </div>}
            </div>
            <div className="preview-footer" aria-live="polite">
              {result ? <><span>PNG · {result.width} × {result.height}</span><span>{result.steps} steps</span></> :
                <span>Example image</span>}
            </div>
          </section>
        </div>
      </main>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
