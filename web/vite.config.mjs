import {fileURLToPath} from 'node:url'
export default {envDir:fileURLToPath(new URL('../',import.meta.url))}
