/**
 * The same stack for `pnpm dev:cloudflare`: state is kept on disk in
 * `.alchemy/` instead of in Cloudflare.
 */
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import { outputs } from "./src/stack.ts"

export default Alchemy.Stack(
  "PrimaVista",
  { providers: Cloudflare.providers(), state: Alchemy.localState() },
  outputs
)
