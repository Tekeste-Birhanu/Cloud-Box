import './App.css'

function App() {
  return (
    <main className="setup-page">
      <header className="topbar">
        <a className="brand" href="/" aria-label="CloudBox home">
          <img src="/cloudbox-icon.svg" alt="" />
          <span>CloudBox</span>
        </a>
        <span className="environment-label">Project setup</span>
      </header>

      <section className="welcome" aria-labelledby="welcome-title">
        <img className="welcome-icon" src="/cloudbox-icon.svg" alt="" aria-hidden="true" />
        <p className="eyebrow">CLIENT FOUNDATION</p>
        <h1 id="welcome-title">CloudBox is ready to build.</h1>
        <p className="welcome-copy">
          A simple, dependable home for storing and organizing your files.
        </p>
        <div className="setup-status">
          <span className="status-indicator" aria-hidden="true" />
          Client setup is complete
        </div>
      </section>

      <footer className="page-footer">Your files, organized.</footer>
    </main>
  )
}

export default App
