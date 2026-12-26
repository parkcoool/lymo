import type { Track } from "@lymo/schemas/doc";
import type { Language } from "@lymo/schemas/shared";
import { FlashList } from "@shopify/flash-list";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { ScrollView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { hasReadableInterpretation } from "@/entities/activity/reading";
import { useReadingResult } from "@/entities/activity/ReadingActivity";
import { visitKey } from "@/entities/library/shelf";
import { useShelf } from "@/entities/library/ShelfProvider";
import useProcessLyrics from "@/entities/player/hooks/useProcessLyrics";
import useTimestampDelayInSeconds from "@/entities/player/hooks/useTimestampDelay";
import Intro from "@/entities/player/ui/Intro";
import Lyrics from "@/entities/player/ui/Lyrics";
import { LyricsFooter, SectionNote, type LyricRow } from "@/entities/player/ui/Lyrics/Lyrics";
import Overview from "@/entities/player/ui/Overview";
import StoryInfo from "@/entities/player/ui/StoryInfo";
import Favorite from "@/entities/player/ui/StoryInfo/Favorite";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import ReadingOptions, { ModeSwitch } from "@/entities/setting/ui/ReadingOptions";
import { reportVersion, type PlayableStory } from "@/entities/story/utils/storyPresentation";
import { suggestSearch } from "@/features/search/searchDraft";
import { albumPalette } from "@/shared/components/Artwork";
import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";
import useAlbumCover from "@/shared/hooks/useAlbumCover";
import { useSyncStore } from "@/shared/models/syncStore";
import type { DeviceMedia } from "@/shared/types/DeviceMedia";
import mixColors from "@/shared/utils/mixColors";

import useIncreaseViews from "../../hooks/useIncreaseViews";
import usePlaybackFrame from "../../hooks/usePlaybackFrame";
import useReadingHistory from "../../hooks/useReadingHistory";
import useTracking from "../../hooks/useTracking";
import { generationProblem } from "../../utils/playerError";
import { readerItems } from "../../utils/readerItems";
import { readingPosition } from "../../utils/readingLine";

import GenerationStatus, { type GenerationStatusProps } from "./GenerationStatus";
import HeaderConfig from "./HeaderConfig";
import LineDetails from "./LineDetails";
import LineFinder from "./LineFinder";
import LiveControls from "./LiveControls";
import PlaybackReactions from "./PlaybackReactions";
import ReportStory, { type ReportTarget } from "./ReportStory";
import SampleControls, { useSample } from "./SampleControls";
import { styles } from "./styles";
import TrackNotes from "./TrackNotes";

interface PlayerViewProps {
  track?: { id: string; data: Track };
  story?: PlayableStory;
  deviceMedia?: DeviceMedia;
  isCompleted?: boolean;
  overviewReady?: boolean;
  openingVisible?: boolean;
  generation?: GenerationStatusProps;
  initialLine?: number;
  language?: Language;
  sample?: boolean;
}

type Menu = "album" | "settings" | "reading" | "find" | number | ReportTarget;

export default function PlayerView({
  track, story, deviceMedia, isCompleted = true, overviewReady = isCompleted, generation,
  initialLine, sample = false, language, openingVisible = false,
}: PlayerViewProps) {
  const { setting } = useSettingStore();
  const { setIsSynced } = useSyncStore();
  const { shelf, dispatch, ready: shelfReady } = useShelf();
  const { bottom, left, right } = useSafeAreaInsets();
  const title = track?.data.title ?? deviceMedia?.title;
  const art = deviceMedia?.albumArtBase64 || track?.data.albumArt?.trim() || undefined;
  const cover = useAlbumCover(sample ? undefined : art);
  const coverColor = deviceMedia?.albumTone ?? cover?.tone ?? albumPalette(title ?? "Lymo")[1];
  const background = useMemo(() => sample ? "#372633" : mixColors([coverColor ?? "#151721", "#0E0E10B5"]), [coverColor, sample]);
  const target = story?.data.language ?? language ?? setting.language;
  const [menu, setMenu] = useState<Menu>();
  const [pausedOverride, setPausedOverride] = useState<boolean>();
  const paused = pausedOverride ?? !setting.autoFollow;
  const [mark, setMark] = useState<number | undefined>(initialLine);
  const [compact, setCompact] = useState(false);
  const compactRef = useRef(false);
  const manualScroll = useRef(false);
  const [manualIntro, setManualIntro] = useState(false);
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = event.nativeEvent.contentOffset.y;
    const scrolled = offset > 92;
    if (offset <= 1 && manualScroll.current) {
      manualScroll.current = false;
      setManualIntro(true);
    }
    if (scrolled !== compactRef.current) {
      if (scrolled) setManualIntro(false);
      compactRef.current = scrolled;
      setCompact(scrolled);
    }
  }, []);
  const close = () => setMenu(undefined);
  const showAlbum = useCallback(() => setMenu("album"), []);
  const showLine = useCallback((index: number) => setMenu(index), []);
  const timed = track?.data.lyricsTiming !== "plain";
  const delay = useTimestampDelayInSeconds(track?.id);
  const sections = useProcessLyrics({ story: story?.data, track: track?.data });
  const rows = useMemo<LyricRow[]>(() => sections.flatMap((section, sectionIndex) =>
    section.lyrics.map((lyric, index) => ({
      lyric, sectionIndex, note: index === 0 ? section.note : null,
      facts: index === 0 ? section.facts : undefined, startsSection: index === 0,
    }))), [sections]);
  const emptyLyrics = !!track && !rows.length;
  const device = timed && !emptyLyrics && !!deviceMedia;
  const annotations = setting.showSectionNotes && setting.readingMode !== "listen";
  const { items: listRows, indices } = useMemo(() => readerItems(rows, annotations), [rows, annotations]);
  const { frame, getReactionTime } = usePlaybackFrame(
    device && track ? deviceMedia?.sessionKey : undefined, rows, delay, track?.data.durationInSeconds ?? 0
  );
  const example = useSample(sample, rows.length, initialLine, menu !== undefined);
  const activeIndex = sample ? example.line : frame?.activeIndex ?? -1;
  const noOverview = !story?.data.overview?.trim() && (overviewReady || generation?.requestFailed);
  const listen = setting.readingMode === "listen" && !emptyLyrics;
  const opening = noOverview || listen ? "unavailable" : !isCompleted && device && track
    ? !generation ? "lookup" : overviewReady ? "readable" : "waiting"
    : "none";
  const covered = menu !== undefined || (device && paused) || (sample && !example.running);
  const tracking = useTracking(
    activeIndex, opening, covered, sample, indices, device ? setting.autoFollow : undefined, frame?.isPlaying
  );
  useIncreaseViews(isCompleted && !sample ? story?.id : undefined);
  const readable = useMemo(() => !!story && hasReadableInterpretation(setting, story.data.overview, sections, !listen),
    [setting, story, sections, listen]);
  useReadingResult(!!generation && !isCompleted, readable, isCompleted, menu !== undefined);

  const storyId = isCompleted ? story?.id : undefined;
  const card = useMemo(() => track ? {
    storyId,
    trackId: track.id, title: track.data.title, artists: track.data.artists, albumArt: track.data.albumArt, language: target,
  } : undefined, [track, target, storyId]);
  useEffect(() => {
    if (card?.storyId && isCompleted && shelfReady && rows.length) {
      dispatch({ type: "resolve", card, lines: rows.map(row => row.lyric) });
    }
  }, [card, dispatch, isCompleted, rows, shelfReady]);
  const saved = useMemo(() => new Set(card ? shelf.clips.filter(clip => visitKey(clip) === visitKey(card) && clip.storyId === card.storyId)
    .map(clip => clip.line) : []), [card, shelf.clips]);
  const validMark = mark !== undefined && mark < rows.length ? mark : undefined;
  const activeSection = rows[validMark ?? activeIndex]?.sectionIndex;
  const position = readingPosition(validMark, tracking.following ? activeIndex : -1, compact, tracking.firstVisible);
  const failure = generation?.requestFailed ? generationProblem(generation.error) : undefined;
  // Only a manual return to the intro clears a bookmark. An unmeasured
  // viewport during startup, loading or a jump must leave it intact.
  useEffect(() => {
    if (tracking.following || validMark !== undefined) {
      manualScroll.current = false;
      setManualIntro(false);
    }
  }, [tracking.following, validMark]);
  const historyLine = position ?? (manualIntro && !compact && !tracking.following ? null : undefined);
  useReadingHistory(!sample && (isCompleted || generation) ? card : undefined, historyLine, !isCompleted);

  const { jumpToLine } = tracking;
  // A marked row can move after the first render when translation and section
  // heights become known. Never fight a drag or return to a superseded result.
  const anchor = useRef(initialLine);
  const layout = [isCompleted, generation?.translationsReady, generation?.sectionNotesStatus,
    overviewReady, setting.textSize, setting.showOriginal, setting.showTranslation, setting.showSectionNotes,
    setting.readingMode].join("|");
  useEffect(() => {
    if (validMark === undefined || anchor.current !== validMark) return;
    const align = () => {
      if (anchor.current === validMark) jumpToLine(validMark, false);
    };
    const next = requestAnimationFrame(align);
    const settled = setTimeout(align, 280);
    return () => {
      cancelAnimationFrame(next);
      clearTimeout(settled);
    };
  }, [validMark, layout, jumpToLine, rows, story?.data.overview]);

  useEffect(() => {
    setPausedOverride(undefined);
    if (setting.autoFollow && device) {
      anchor.current = undefined;
      setMark(undefined);
    }
  }, [device, setting.autoFollow]);

  const goTo = (line: number) => {
    if (!rows[line]) return;
    anchor.current = line;
    if (device) setPausedOverride(true);
    if (sample) {
      example.setRunning(false);
      example.setLine(line);
    }
    close();
    setMark(line);
    jumpToLine(line);
  };
  const returnToPlayback = (resume: boolean) => {
    // A one-off move is not a search selection. Even with scrolling
    // paused, the highlight should advance with the next playback frame.
    anchor.current = undefined;
    setMark(undefined);
    if (resume) tracking.handleMoveToCurrent();
    else jumpToLine(activeIndex);
  };
  const toggleFollow = () => {
    setPausedOverride(!paused);
    if (paused) returnToPlayback(true);
  };
  const findVersion = () => {
    if (deviceMedia) {
      suggestSearch(deviceMedia.title, deviceMedia.artist);
      setIsSynced(false);
    } else if (track) suggestSearch(track.data.title, track.data.artists[0]);
    router.dismissTo("/search");
  };
  const header = compact && title ? title : sample ? "무음 예시" : emptyLyrics ? "곡 정보" : !timed ? "읽기 전용" : device ? paused ? "자동 이동 꺼짐" : "가사 연동 중" : "가사 해석";
  const detailIndex = typeof menu === "number" ? menu : undefined;
  const reportFor = (line?: number) => {
    if (sample || !track || story?.data.userId !== "bot") return;
    const version = reportVersion(story.data, isCompleted, openingVisible && (!listen || menu === "album"), line);
    if (!version) return;
    return (back?: ReportTarget["back"]) => setMenu({
      back, title: track.data.title, artwork: track.data.albumArt,
      input: { storyId: story.id, trackId: track.id, language: target, ...version,
        ...(line !== undefined && { line }) },
    });
  };
  const live = device && !!track && !sample;
  const inset = live || sample ? 0 : bottom;
  const reportWhole = reportFor();
  const reportLine = detailIndex !== undefined ? reportFor(detailIndex) : undefined;
  return (
    <View style={styles.wrapper}>
      <HeaderConfig backgroundColor={compact ? colors.background : background} title={header} trackId={timed && !emptyLyrics && !track?.id.startsWith("choice-") ? track?.id : undefined}
        language={target} position={position} sample={sample} settingsOpen={menu === "settings"} onSettingsChange={open => setMenu(open ? "settings" : undefined)}
        album={compact && title && track ? { image: cover?.image, uri: cover?.inline, onPress: showAlbum } : undefined}
        onReport={reportWhole && (() => reportWhole("settings"))}
        onDisplay={() => setMenu("reading")} onFind={rows.length ? () => setMenu("find") : undefined}
      />
      <View style={[styles.viewport, { paddingLeft: left, paddingRight: right }]}>
        <FlashList
          ref={tracking.listRef}
          // Let the cover grow into the viewport while loading at the top.
          // Keep the reader's place once the heading has collapsed.
          maintainVisibleContentPosition={{ disabled: !compact }}
          // RN 0.81 Android otherwise changes collapsableChildren when the
          // scroll anchor toggles. Fabric can insert a flattened row container
          // that was never mounted. Explicit alignment keeps children native
          // from the first frame. No interval, offsets or paging are enabled.
          snapToAlignment="start"
          renderScrollComponent={ScrollView}
          style={styles.content}
          contentContainerStyle={{ paddingBottom: inset }}
          data={listRows}
          keyExtractor={item => item ? item.kind + item.line : "inset"}
          drawDistance={530}
          // Match FlashList's own anchor, even for the last pixel of a tall note.
          viewabilityConfig={{ minimumViewTime: 0, itemVisiblePercentThreshold: 0 }}
          onScroll={handleScroll}
          onMomentumScrollEnd={event => {
            handleScroll(event);
            manualScroll.current = false;
          }}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          onScrollBeginDrag={() => {
            manualScroll.current = true;
            anchor.current = undefined;
            setMark(undefined);
            if (sample) example.setRunning(false);
            tracking.handleDrag();
          }}
          {...{
            onBegan: tracking.handleContactStart, onActivated: tracking.handleContactStart,
            onCancelled: tracking.handleContactEnd, onFailed: tracking.handleContactEnd,
            onEnded: tracking.handleContactEnd,
          }}
          onViewableItemsChanged={tracking.handleViewableItemsChanged}
          ListHeaderComponent={
            <View style={styles.topContent}>
              <Intro title={title} artists={track?.data.artists ?? (deviceMedia ? [deviceMedia.artist] : undefined)}
                album={track?.data.album ?? deviceMedia?.album} image={cover?.image} inline={cover?.inline} coverColor={background}
                sample={sample} publishedAt={track?.data.publishedAt} onDetails={track ? showAlbum : undefined}>
                {story && isCompleted && !sample && <Favorite storyId={story.id} favoriteCount={story.data.stats.favoriteCount} />}
              </Intro>
              {!sample && !story && !generation && !overviewReady &&
                <View style={styles.loading}>
                  <ActivityIndicator color={colors.accent} size="small" />
                  <Text style={styles.status} accessibilityLiveRegion="polite">{!track ? "곡 정보를 찾고 있어요." :
                    "해석을 준비하고 있어요."}</Text>
                </View>}
              {track && !emptyLyrics && <View style={styles.modes}><ModeSwitch /></View>}
              {track && !listen && <Overview overview={story?.data.overview} ai={story?.data.userId === "bot"}
                facts={story?.data.generation?.overview?.groundedFacts} ready={overviewReady}
                onExpand={tracking.handleExpand} />}
              {!emptyLyrics && generation && <GenerationStatus {...generation} failure={failure} onSearch={findVersion} />}
              {emptyLyrics && <Text style={styles.helper}>이 버전에는 가사가 없어요.</Text>}
              {!timed && !emptyLyrics && <Text style={styles.helper}>시간 정보가 없어요. 원하는 줄로 직접 이동할 수 있어요.</Text>}
              {(emptyLyrics || (deviceMedia && !failure?.searchFirst)) && <Pressable accessibilityRole="button" onPress={findVersion} style={styles.alternate}>
                <Glyph name="search" color={colors.accent} size={17} />
                <Text style={styles.action}>다른 버전 찾기</Text>
              </Pressable>}
            </View>
          }
          // FlashList clamps programmatic moves to the end of the last item,
          // excluding footers. Keep its translation clear of floating controls.
          getItemType={item => item?.kind ?? "inset"}
          renderItem={({ item }) => !item ?
            <View style={{ height: sample ? 35 : bottom + (device ? 98 : 46) }} /> :
            item.kind === "note" ? <SectionNote row={item.row} active={activeSection === item.row.sectionIndex} /> :
            <Lyrics row={item.row} index={item.line} activeLine={validMark === undefined && item.line === activeIndex}
              marked={validMark === item.line} saved={saved.has(item.line)} onSelect={showLine}
              sectionSpace={item.row.startsSection && listRows[indices[item.line] - 1]?.kind !== "note"} />}
          ListFooterComponent={<>
            {story && !sample && <StoryInfo story={story} isCompleted={isCompleted} onReport={reportWhole && (() => reportWhole())} />}
            <LyricsFooter provider={sample || emptyLyrics ? undefined : story?.data.lyricsProvider} />
          </>}
        />
        {compact && <LinearGradient pointerEvents="none" colors={[colors.background, "#0E0E1000"]} style={styles.topShade} />}
        <LinearGradient pointerEvents="none" colors={["#0E0E1000", colors.background, colors.background]}
          locations={[0, 22 / (inset + 22), 1]}
          style={[styles.footShade, { height: inset + 22 }]} />
      </View>
      {live && <LiveControls line={frame?.progressIndex ?? -1} total={rows.length} playing={frame?.isPlaying}
        currentIsAbove={tracking.currentIsAbove} follow={!paused} onToggle={toggleFollow}
        onReturn={tracking.showMoveToCurrent ? () => returnToPlayback(!paused) : undefined}>
        {story && frame && isCompleted && (
          <PlaybackReactions key={`${story.id}:${frame.sessionKey}:${frame.seekVersion}`}
            hidden={menu !== undefined} storyId={story.id} bucketIndex={frame.bucketIndex} getReactionTime={getReactionTime} />
        )}
      </LiveControls>}
      {sample && <SampleControls sample={example} onResume={() => {
        anchor.current = undefined;
        setMark(undefined);
        tracking.handleMoveToCurrent();
      }} move={line => {
        example.setLine(line);
        anchor.current = undefined;
        setMark(undefined);
        jumpToLine(line);
      }} />}
      {typeof menu === "object" && <ReportStory target={menu} onClose={close}
        onBack={menu.back === undefined ? undefined : () => setMenu(menu.back)} />}
      {menu === "album" && track && <TrackNotes track={track.data} story={story} sample={sample} tint={background}
        fallbackAlbum={deviceMedia?.album} onReport={reportWhole && (() => reportWhole("album"))}
        image={cover?.image} uri={cover?.inline} ready={overviewReady || !!generation?.requestFailed}
        onClose={close} onSearch={() => { close(); findVersion(); }} />}
      {menu === "reading" && <ReadingOptions onClose={close} />}
      {menu === "find" && <LineFinder rows={rows} onClose={close} onMove={goTo} />}
      {detailIndex !== undefined && card && rows[detailIndex] && <LineDetails line={detailIndex}
        onReport={reportLine && (() => reportLine(detailIndex))}
        row={rows[detailIndex]} card={card} allowWord={isCompleted} note={sections[rows[detailIndex].sectionIndex]?.note} onClose={close} />}
    </View>
  );
}
