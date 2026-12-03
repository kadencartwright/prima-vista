/**
 * `pnpm run deploy` puts the app in your Cloudflare account and prints its URL.
 */
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import { outputs } from "./src/stack.ts"

export default Alchemy.Stack(
  "PrimaVista",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  outputs
)
