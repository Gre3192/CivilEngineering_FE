import AppRoutes from './AppRoutes'
import ProjectRuntime from './project/ProjectRuntime'

function App() {
  return (
    <>
      <AppRoutes />
      {/* progetto aperto: scorciatoie, salvataggi, file aperti dal sistema, avvisi */}
      <ProjectRuntime />
    </>
  )
}

export default App
