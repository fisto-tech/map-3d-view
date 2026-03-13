import { useState } from 'react'
import reactLogo from './assets/react.svg'
import viteLogo from './assets/vite.svg'
import heroImg from './assets/hero.png'
import './App.css'
import MapPage from '../Mappage'

function App() {
  const [count, setCount] = useState(0)

  return (
    <>
      <MapPage />
    </>
  )
}

export default App
