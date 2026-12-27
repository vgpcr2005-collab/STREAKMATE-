import {api} from './api'

export const challenge=(operation,payload={})=>api('challenges',{operation,...payload})
