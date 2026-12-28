// import { setUserApi as setUserApiAction } from '@renderer/utils/ipc'
import musicSdk from '@/utils/musicSdk'
// import apiSourceInfo from '@renderer/utils/musicSdk/api-source-info'
import { updateSetting } from './common'
import settingState from '@/store/setting/state'
import { destroyUserApi, setUserApi } from './userApi'
import { logger, toLogText } from '@/utils/logger'

let pendingSource: { id: string, remaining: string[] } | undefined

const selectSource = (id: string) => {
  if (id === settingState.setting['common.apiSource']) return
  updateSetting({ 'common.apiSource': id })
  requestAnimationFrame(() => {
    if (id === settingState.setting['common.apiSource']) global.state_event.apiSourceUpdated(id)
  })
}

export const completeApiSourceInit = (id: string, success: boolean, error?: unknown): boolean => {
  if (pendingSource?.id !== id) return false
  if (!success && error) logger.warn('ApiSource', toLogText(error))
  const next = success ? undefined : pendingSource.remaining.shift()
  if (next) {
    pendingSource.id = next
    selectSource(next)
    loadSource(next)
    return false
  }
  pendingSource = undefined
  global.lx.apiInitPromise[2](success)
  return true
}

const loadSource = (id: string) => {
  const attempt = pendingSource
  const isCurrent = () => pendingSource === attempt && pendingSource?.id === id
  void setUserApi(id, isCurrent).catch(err => {
    if (isCurrent()) completeApiSourceInit(id, false, err)
  })
}

/**
 * 切换音源。
 * 返回本次切换的加载结果（Promise<boolean>）。
 * 说明：函数体本身同步地把 setting/apiInitPromise 摆好，真正的脚本加载在
 * apiInitPromise[0] 上 resolve——成功走 userApi/index.ts 的 init 事件，
 * 失败走 setUserApi 的 catch。调用方若要"等切好再做事"，必须 await 返回值。
 */
export const setApiSource = async(apiId: string, backupIds: readonly string[] = []): Promise<boolean> => {
  if (pendingSource?.id === apiId) return global.lx.apiInitPromise[0]
  if (!global.lx.apiInitPromise[1]) global.lx.apiInitPromise[2](false)
  if (global.lx.apiInitPromise[1]) {
    global.lx.apiInitPromise[0] = new Promise(resolve => {
      global.lx.apiInitPromise[1] = false
      global.lx.apiInitPromise[2] = (result: boolean) => {
        global.lx.apiInitPromise[1] = true
        resolve(result)
      }
    })
  }
  pendingSource = undefined
  selectSource(apiId)
  if (/^user_api/.test(apiId)) {
    pendingSource = { id: apiId, remaining: [...new Set(backupIds)].filter(id => id !== apiId && /^user_api/.test(id)) }
    loadSource(apiId)
  } else {
    // @ts-expect-error
    global.lx.qualityList = musicSdk.supportQuality[apiId] ?? {}
    destroyUserApi()
    if (!global.lx.apiInitPromise[1]) global.lx.apiInitPromise[2](true)
    // apiSource.value = apiId
    // void setUserApiAction(apiId)
  }

  return global.lx.apiInitPromise[0]
}

