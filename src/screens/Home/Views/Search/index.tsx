import { useRef, useEffect } from 'react'
import { type LayoutChangeEvent, View } from 'react-native'

// import music from '@/utils/musicSdk'
// import InsetShadow from 'react-native-inset-shadow'
// import TipList from './components/TipList'
// import MusicList from './components/MusicList'
import HeaderBar, { type HeaderBarProps, type HeaderBarType } from './HeaderBar'
import searchState, { type SearchType } from '@/store/search/state'
import searchMusicState from '@/store/search/music/state'
import searchSonglistState from '@/store/search/songlist/state'
import { getSearchSetting, saveSearchSetting } from '@/utils/data'
import { createStyle } from '@/utils/tools'
import TipList, { type TipListType } from './TipList'
import List, { type ListType } from './List'
import { ARTIST_SOURCES, isArtistSource, type ArtistSource, type ArtistResult } from '@/core/search/artist'
import { addHistoryWord, setSearchText, setSearchType } from '@/core/search/search'


interface SearchInfo {
  temp_source: LX.OnlineSource
  source: LX.OnlineSource | 'all'
  searchType: SearchType
  librarySource: LX.OnlineSource | 'all'
  artistSource: ArtistSource
}

export default () => {
  const headerBarRef = useRef<HeaderBarType>(null)
  const searchTipListRef = useRef<TipListType>(null)
  const listRef = useRef<ListType>(null)
  const layoutHeightRef = useRef<number>(0)
  const searchInfo = useRef<SearchInfo>({ temp_source: 'kw', source: 'kw', searchType: 'music', librarySource: 'kw', artistSource: 'all' })
  const timeoutRef = useRef<NodeJS.Timeout | null>(null)
  const inputText = useRef(searchState.searchText)

  const setSearchMode = (type: SearchType) => {
    const info = searchInfo.current
    info.searchType = type
    info.source = type === 'artist' ? info.artistSource : info.librarySource
    const sources = type === 'artist' ? ARTIST_SOURCES : type === 'songlist' ? searchSonglistState.sources : searchMusicState.sources
    headerBarRef.current?.setSourceList(sources, info.source)
  }

  useEffect(() => {
    void getSearchSetting().then(info => {
      // info.type = 'music'
      searchInfo.current.temp_source = info.temp_source
      searchInfo.current.librarySource = info.source
      searchInfo.current.artistSource = info.artistSource ?? 'all'
      setSearchMode(info.type)
      headerBarRef.current?.setText(searchState.searchText)
      listRef.current?.loadList(searchState.searchText, searchInfo.current.source, searchInfo.current.searchType)
    })

    const handleTypeChange = (type: SearchType) => {
      setSearchMode(type)
      void saveSearchSetting({ type })
      listRef.current?.loadList(searchState.searchText, searchInfo.current.source, type)
    }
    global.app_event.on('searchTypeChanged', handleTypeChange)

    return () => {
      global.app_event.off('searchTypeChanged', handleTypeChange)
    }
  }, [])


  const handleLayout = (e: LayoutChangeEvent) => {
    layoutHeightRef.current = e.nativeEvent.layout.height
  }

  const handleSourceChange: HeaderBarProps['onSourceChange'] = (source) => {
    searchInfo.current.source = source
    if (searchInfo.current.searchType === 'artist') {
      const artistSource = isArtistSource(source) ? source : 'all'
      searchInfo.current.artistSource = artistSource
      void saveSearchSetting({ artistSource })
    } else {
      searchInfo.current.librarySource = source
      void saveSearchSetting({ source })
    }
    handleSearch(inputText.current)
  }
  const handleTipSearch: HeaderBarProps['onTipSearch'] = (text) => {
    inputText.current = text
    if (searchInfo.current.searchType === 'artist') return
    // A04-014：上游原样把这个 setTimeout 的句柄直接丢弃，handleHideTipList 只清
    // handleShowTipList 存下的那个 —— 输入后 500ms 内提交/失焦时，延时回调仍会执行
    // 并打开联想列表。纳入同一个 timeoutRef 统一管理。
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null
      searchTipListRef.current?.search(text, layoutHeightRef.current)
    }, 500)
  }
  const handleHideTipList = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
    searchTipListRef.current?.hide()
  }
  const handleSearch: HeaderBarProps['onSearch'] = (text) => {
    handleHideTipList()
    text = text.trim()
    inputText.current = text
    setSearchText(text)
    headerBarRef.current?.setText(text)
    headerBarRef.current?.blur()
    void addHistoryWord(text)
    listRef.current?.loadList(text, searchInfo.current.source, searchInfo.current.searchType)
  }
  const handleArtist = (name: string, source: ArtistResult['source']) => {
    setSearchText(name)
    setSearchType('music')
    searchInfo.current.librarySource = source
    void saveSearchSetting({ source })
    global.app_event.searchTypeChanged('music')
    handleSearch(name)
  }

  const handleShowTipList: HeaderBarProps['onShowTipList'] = () => {
    if (searchInfo.current.searchType === 'artist') return
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(() => {
      searchTipListRef.current?.show(layoutHeightRef.current)
    }, 500)
  }

  return (
    <View style={styles.container}>
      <HeaderBar
        ref={headerBarRef}
        onSourceChange={handleSourceChange}
        onTipSearch={handleTipSearch}
        onSearch={handleSearch}
        onHideTipList={handleHideTipList}
        onShowTipList={handleShowTipList}
      />
      <View style={styles.content} onLayout={handleLayout}>
        <TipList ref={searchTipListRef} onSearch={handleSearch} />
        <List ref={listRef} onSearch={handleSearch} onArtist={handleArtist} />
      </View>
    </View>
  )
}

const styles = createStyle({
  container: {
    width: '100%',
    flex: 1,
  },
  content: {
    flex: 1,
  },
})
