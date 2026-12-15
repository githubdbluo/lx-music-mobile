import { memo, useState, useEffect, useCallback } from 'react'
import { ScrollView, View, StyleSheet } from 'react-native'
import Text from '@/components/common/Text'
import { useI18n } from '@/lang'
import { getPlayCount } from '@/core/player/playCount'
import { setNavActiveId } from '@/core/common'
import commonState from '@/store/common/state'
import { useBackHandler } from '@/utils/hooks/useBackHandler'
import { useHomeQuery } from '../../HeaderSearch'
import { SettingsFilter } from './components/Section'
import Basic from './settings/Basic'
import Player from './settings/Player'
import LyricDesktop from './settings/LyricDesktop'
import Search from './settings/Search'
import List from './settings/List'
import Backup from './settings/Backup'
import CleanCache from './settings/CleanCache'
import Log from './settings/Log'
import Version from './settings/Version'
import About from './settings/About'

type TFn = ReturnType<typeof useI18n>
const formatPlayTime = (seconds: number, t: TFn) => {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (h > 0) return t('setting_play_count_time_hm', { h, m })
  return t('setting_play_count_time_m', { m })
}

const PlayCountBlock = memo(() => {
  const t = useI18n()
  const [playCount, setPlayCount] = useState(getPlayCount())
  useEffect(() => {
    // 组件可见期间定时刷新统计（与 core 结算周期 playCount.ts 的 10 秒对齐）
    const timer = setInterval(() => {
      setPlayCount(getPlayCount())
    }, 10000)
    return () => { clearInterval(timer) }
  }, [])

  return (
    <View style={{ padding: 14 }}>
      <Text size={13} color={'#999'}>
        {t('setting_play_count_summary', {
          count: playCount.playedCount,
          day: playCount.dayCount,
          time: formatPlayTime(playCount.playTime, t),
        })}
      </Text>
    </View>
  )
})

export default () => {
  const query = useHomeQuery('setting').trim().toLocaleLowerCase()
  useBackHandler(useCallback(() => {
    if (Object.keys(commonState.componentIds).length !== 1 || commonState.navActiveId !== 'nav_setting') return false
    setNavActiveId(commonState.lastNavActiveId)
    return true
  }, []))

  return (
    <SettingsFilter.Provider value={query}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Basic />
        <Player />
        <LyricDesktop />
        <Search />
        <List />
        <Backup />
        <CleanCache />
        <Log />
        <Version />
        <About />
        {!query && <PlayCountBlock />}
      </ScrollView>
    </SettingsFilter.Provider>
  )
}

const styles = StyleSheet.create({ content: { gap: 18, paddingVertical: 10 } })
