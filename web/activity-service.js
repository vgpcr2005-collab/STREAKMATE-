import {api} from './api'

export const activity=(operation,payload={})=>api('activity',{operation,...payload})
export const milestoneLevels=[3,7,14,30,60,100]
