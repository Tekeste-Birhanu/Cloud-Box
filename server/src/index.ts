import { app } from './app.js'
import './config/env.js'

const port = Number(process.env.PORT ?? 3000)

app.listen(port, () => {
  console.log(`CloudBox API listening on port ${port}`)
})
