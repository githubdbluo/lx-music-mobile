import state, { type InitState, type Source } from './state'
import { similar } from '@/utils/common'
import { deduplicationList, toNewMusicInfo } from '@/utils'


export interface SearchResult {
  list: LX.Music.MusicInfoOnline[]
  allPage: number
  limit: number
  total: number
  source: LX.OnlineSource
}


interface RankedSearchResult {
  item: LX.Music.MusicInfoOnline
  sourceOrder: number
  sourceRank: number
  originalIndex: number
}

const normalizeSearchText = (value: unknown) => String(value ?? '')
  .toLowerCase()
  .replace(/[\s~～〜·・•,，。.!！?？:：;；'"“”‘’`()（）[\]【】<>《》{}｛｝\-_/\\|&＆、]/g, '')

const getTitleMatchScore = (keyword: string, name: string) => {
  const query = normalizeSearchText(keyword)
  const title = normalizeSearchText(name)
  if (!query || !title) return 0
  if (query === title) return 1
  if (title.length >= 2 && (query.startsWith(title) || query.endsWith(title))) return 0.96
  if (title.startsWith(query)) return 0.9
  if (title.includes(query)) return 0.82
  if (query.includes(title)) return 0.78
  return similar(query, title) * 0.6
}

const getSingerMatchScore = (keyword: string, singer: string) => {
  const query = normalizeSearchText(keyword)
  const artist = normalizeSearchText(singer)
  if (!query || !artist) return 0
  if (query === artist) return 1
  const parts = String(singer)
    .split(/\s*[/、,&;|]\s*|\s+(?:feat\.?|ft\.?)\s+/i)
    .flatMap(part => [
      normalizeSearchText(part),
      normalizeSearchText(part.replace(/[（[(【][^)）\]】]*[)）\]】]/g, '')),
    ])
    .filter(part => part.length >= 2)
  if (artist.length >= 2 && (query.includes(artist) || artist.includes(query))) return 0.95
  if (parts.some(part => query === part)) return 1
  if (parts.some(part => query.includes(part) || part.includes(query))) return 0.95
  return 0
}

/**
 * 聚合搜索排序：歌名/歌手匹配优先，其次参考各平台原始排名和跨平台一致度。
 * 不能把歌手名长度计入编辑距离，否则“陈奕迅”会输给名字更短的翻唱。
 */
const handleSortList = (candidates: RankedSearchResult[], keyword: string) => {
  const consensus = new Map<string, { sources: Set<string>, bestRank: number }>()
  for (const candidate of candidates) {
    const key = `${normalizeSearchText(candidate.item.name)}|${normalizeSearchText(candidate.item.singer)}`
    const group = consensus.get(key) ?? { sources: new Set<string>(), bestRank: Number.POSITIVE_INFINITY }
    group.sources.add(candidate.item.source)
    group.bestRank = Math.min(group.bestRank, candidate.sourceRank)
    consensus.set(key, group)
  }

  return candidates
    .map(candidate => {
      const { item, sourceRank, sourceOrder, originalIndex } = candidate
      const key = `${normalizeSearchText(item.name)}|${normalizeSearchText(item.singer)}`
      const group = consensus.get(key)!
      const titleScore = getTitleMatchScore(keyword, item.name)
      const singerScore = getSingerMatchScore(keyword, item.singer)
      const platformRankScore = sourceRank === 0 ? 40 : Math.max(0, 20 - sourceRank)
      const consensusScore = (group.sources.size - 1) * 10 + (group.bestRank === 0 ? 20 : Math.max(0, 20 - group.bestRank))
      const score = titleScore * 100 + singerScore * 30 + platformRankScore + consensusScore
      return { item, score, sourceOrder, sourceRank, originalIndex }
    })
    .sort((a, b) =>
      b.score - a.score ||
      a.sourceOrder - b.sourceOrder ||
      a.sourceRank - b.sourceRank ||
      a.originalIndex - b.originalIndex,
    )
    .map(item => item.item)
}


const setLists = (results: SearchResult[], page: number, text: string): LX.Music.MusicInfoOnline[] => {
  let pages = []
  let totals = []
  let limit = 0
  let candidates = [] as RankedSearchResult[]
  let sourceOrder = 0
  let originalIndex = 0
  for (const source of results) {
    state.maxPages[source.source] = source.allPage
    limit = Math.max(source.limit, limit)
    if (source.allPage < page) continue
    source.list.forEach((item, sourceRank) => {
      candidates.push({
        item: toNewMusicInfo(item) as LX.Music.MusicInfoOnline,
        sourceOrder,
        sourceRank,
        originalIndex: originalIndex++,
      })
    })
    sourceOrder++
    pages.push(source.allPage)
    totals.push(source.total)
  }
  const list = handleSortList(candidates, text)
  let listInfo = state.listInfos.all
  listInfo.maxPage = Math.max(0, ...pages)
  const total = Math.max(0, ...totals)
  if (page == 1 || (total && list.length)) listInfo.total = total
  else listInfo.total = limit * page
  // listInfo.limit = limit
  listInfo.page = page
  listInfo.list = deduplicationList(page > 1 ? [...listInfo.list, ...list] : list)
  state.source = 'all'

  return listInfo.list
}

const setList = (datas: SearchResult, page: number, text: string): LX.Music.MusicInfoOnline[] => {
  // console.log(datas.source, datas.list)
  let listInfo = state.listInfos[datas.source]!
  const list = datas.list.map(s => toNewMusicInfo(s) as LX.Music.MusicInfoOnline)
  listInfo.list = deduplicationList(page == 1 ? list : [...listInfo.list, ...list])
  if (page == 1 || (datas.total && datas.list.length)) listInfo.total = datas.total
  else listInfo.total = datas.limit * page
  listInfo.maxPage = datas.allPage
  listInfo.page = page
  listInfo.limit = datas.limit
  state.source = datas.source

  return listInfo.list
}

export default {
  setSource(source: InitState['source']) {
    state.source = source
  },
  setSearchText(searchText: InitState['searchText']) {
    state.searchText = searchText
  },
  setListInfo(result: SearchResult | SearchResult[], page: number, text: string) {
    if (Array.isArray(result)) {
      return setLists(result, page, text)
    } else {
      return setList(result, page, text)
    }
  },
  clearListInfo(sourceId: Source) {
    let listInfo = state.listInfos[sourceId]!
    listInfo.list = []
    listInfo.page = 0
    listInfo.maxPage = 0
    listInfo.total = 0
  },
}
