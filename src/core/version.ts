import { downloadNewVersion, getVersionInfo } from '@/utils/version'
import versionActions from '@/store/version/action'
import versionState, { type InitState } from '@/store/version/state'
import { getIgnoreVersion, getIgnoreVersionFailTipTime, saveIgnoreVersion, saveIgnoreVersionFailTipTime } from '@/utils/data'
import { showVersionModal } from '@/navigation'
import { Navigation } from 'react-native-navigation'
import { toast } from '@/utils/tools'
import { raceWithTimeout } from '@/core/music/timeout'
import { logger, toLogText } from '@/utils/logger'

// 检查更新的总超时：30 秒内未完成视为失败，避免网络异常时无限卡在「检查更新中」
const VERSION_CHECK_TIMEOUT_MS = 30_000

// 版本比较（支持构建序号）：如 "1.9.1" 与 "1.9.1-b8" 比较时，主版本相同则比 b 序号
// compareVer 会把 "1.9.1-b8" 的 -b8 当作负值导致误判为更旧，这里专门处理
const compareVerWithBuild = (currentVer: string, targetVer: string): -1 | 0 | 1 => {
  const parse = (s: string) => {
    const [main, build] = s.split('-')
    const nums = (main || '').split('.').map(n => Number.parseInt(n, 10) || 0)
    const buildNum = build ? (Number.parseInt(build.replace(/[^0-9]/g, ''), 10) || 0) : 0
    return { nums, buildNum }
  }
  const c = parse(currentVer)
  const t = parse(targetVer)
  const len = Math.max(c.nums.length, t.nums.length)
  for (let i = 0; i < len; i++) {
    const cn = c.nums[i] || 0
    const tn = t.nums[i] || 0
    if (cn > tn) return 1
    if (cn < tn) return -1
  }
  if (c.buildNum > t.buildNum) return 1
  if (c.buildNum < t.buildNum) return -1
  return 0
}

export const showModal = () => {
  if (versionState.showModal) return
  versionActions.setVisibleModal(true)
  showVersionModal()
}

export const hideModal = (componentId: string) => {
  if (!versionState.showModal) return
  versionActions.setVisibleModal(false)
  void Navigation.dismissOverlay(componentId)
}

interface CheckUpdateOptions {
  showModal?: boolean
}

let pendingCheck: Promise<InitState['versionInfo']> | null = null

const fetchVersionInfo = async(): Promise<InitState['versionInfo']> => {
  versionActions.setVersionInfo({ status: 'checking', isLatest: false, isUnknown: false })
  let versionInfo: InitState['versionInfo'] = { ...versionState.versionInfo }
  try {
    // 总超时兜底：30 秒内未完成视为失败，避免网络异常时无限卡在"检查更新中"
    const { version, desc, history } = await raceWithTimeout(getVersionInfo(), VERSION_CHECK_TIMEOUT_MS, { message: 'timeout' })
    versionInfo.newVersion = {
      version,
      desc,
      history,
    }
  } catch (err) {
    versionInfo.newVersion = {
      version: '0.0.0',
      desc: '',
      history: [],
    }
  }
  // const versionInfo = {
  //   version: '1.9.0',
  //   desc: '- 更新xxx\n- 修复xxx123的萨达修复xxx123的萨达修复xxx123的萨达修复xxx123的萨达修复xxx123的萨达',
  //   history: [{ version: '1.8.0', desc: '- 更新xxx22\n- 修复xxx22' }, { version: '1.7.0', desc: '- 更新xxx22\n- 修复xxx22' }],
  // }
  if (versionInfo.newVersion.version == '0.0.0') {
    versionInfo.isUnknown = true
    versionInfo.isLatest = false
    versionInfo.status = 'error'
  } else {
    versionInfo.status = 'idle'
    versionInfo.isUnknown = false
    // 用真实构建版本（process.versions.app，含 b 序号）比较，避免 1.9.1 恒小于 1.9.1-bN 导致永远提示更新
    versionInfo.isLatest = compareVerWithBuild(process.versions.app, versionInfo.newVersion.version) != -1
  }

  versionActions.setVersionInfo(versionInfo)
  return versionInfo
}

export const checkUpdate = async({ showModal: shouldShowModal = true }: CheckUpdateOptions = {}) => {
  if (!pendingCheck) {
    pendingCheck = fetchVersionInfo().finally(() => {
      pendingCheck = null
    })
  }
  const versionInfo = await pendingCheck

  if (shouldShowModal && !versionInfo.isLatest) {
    if (versionInfo.isUnknown) {
      const time = await getIgnoreVersionFailTipTime()
      if (Date.now() - time < 7 * 86400000) return versionInfo
      saveIgnoreVersionFailTipTime(Date.now())
      toast(global.i18n.t('version_tip_unknown'))
    } else if (versionInfo.newVersion && versionInfo.newVersion.version != await getIgnoreVersion()) {
      showModal()
    }
  }
  return versionInfo
  // console.log(compareVer(process.versions.app, versionInfo.version))
  // console.log(process.versions.app, versionInfo.version)
}

export const refreshVersionInfo = () => {
  const { status } = versionState.versionInfo
  if (status === 'downloading' || status === 'downloaded') return
  void checkUpdate({ showModal: false })
}

export const openVersionModal = () => {
  showModal()
  refreshVersionInfo()
}

export const downloadUpdate = () => {
  versionActions.setVersionInfo({ status: 'downloading' })
  versionActions.setProgress({ total: 0, current: 0 })

  downloadNewVersion(versionState.versionInfo.newVersion!.version, (total: number, current: number) => {
    // console.log(total, current)
    versionActions.setProgress({ total, current })
  }).then(() => {
    versionActions.setVersionInfo({ status: 'downloaded' })
  }).catch((err) => {
    versionActions.setVersionInfo({ status: 'error' })
    logger.warn('Update', 'downloadUpdate failed: ' + toLogText(err))
  })
}


export const setIgnoreVersion = (version: InitState['ignoreVersion']) => {
  versionActions.setIgnoreVersion(version)
  saveIgnoreVersion(version)
}
