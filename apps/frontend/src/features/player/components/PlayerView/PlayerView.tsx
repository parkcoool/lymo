import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import type { Track } from "@lymo/schemas/doc";
import type { Language } from "@lymo/schemas/shared";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { FlatList } from "react-native-gesture-handler";
import { LayoutAnimationConfig } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { visitKey } from "@/entities/library/shelf";
import { useShelf } from "@/entities/library/ShelfProvider";
import useProcessLyrics from "@/entities/player/hooks/useProcessLyrics";
import useTimestampDelayInSeconds from "@/entities/player/hooks/useTimestampDelay";
import Intro from "@/entities/player/ui/Intro";
import Lyrics from "@/entities/player/ui/Lyrics";
import { LyricsFooter, type LyricRow } from "@/entities/player/ui/Lyrics/Lyrics";
import Overview from "@/entities/player/ui/Overview";
import StoryInfo from "@/entities/player/ui/StoryInfo";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import ReadingOptions, { ModeSwitch } from "@/entities/setting/ui/ReadingOptions";
import type { PlayableStory } from "@/entities/story/utils/storyPresentation";
import { suggestSearch } from "@/features/search/searchDraft";
import { albumPalette } from "@/shared/components/Artwork";
import { colors } from "@/shared/constants/colors";
import useDominantColorQuery from "@/shared/hooks/useDominantColorQuery";
import { useSyncStore } from "@/shared/models/syncStore";
import type { DeviceMedia } from "@/shared/types/DeviceMedia";
import mixColors from "@/shared/utils/mixColors";

import useIncreaseViews from "../../hooks/useIncreaseViews";
import usePlaybackFrame from "../../hooks/usePlaybackFrame";
import useReadingHistory from "../../hooks/useReadingHistory";
import useTracking from "../../hooks/useTracking";
import MoveToCurrent from "../MoveToCurrent";

import GenerationStatus, { type GenerationStatusProps } from "./GenerationStatus";
import HeaderConfig from "./HeaderConfig";
import LineDetails from "./LineDetails";
import LineFinder from "./LineFinder";
import PlaybackReactions from "./PlaybackReactions";
import SampleControls, { useSample } from "./SampleControls";
import { styles } from "./styles";

interface PlayerViewProps {
  track?: { id: string; data: Track };
  story?: PlayableStory;
  deviceMedia?: DeviceMedia;
  isCompleted?: boolean;
  overviewReady?: boolean;
  generation?: GenerationStatusProps;
  initialLine?: number;
  language?: Language;
  sample?: boolean;
}

type Menu = "settings" | "reading" | "find" | number;

export default function PlayerView({
  track, story, deviceMedia, isCompleted = true, overviewReady = isCompleted, generation,
  initialLine, sample = false, language,
}: PlayerViewProps) {
  const { setting } = useSettingStore();
  const { setIsSynced } = useSyncStore();
  const { shelf } = useShelf();
  const { bottom, left, right } = useSafeAreaInsets();
  const title = track?.data.title ?? deviceMedia?.title;
  const art = track?.data.albumArt?.trim() || deviceMedia?.albumArtBase64?.trim() || undefined;
  const { data: coverColor } = useDominantColorQuery(art, albumPalette(title ?? "Lymo")[1]);
  const background = useMemo(() => sample ? "#222347" : mixColors([coverColor ?? "#151721", "#090B10B8"]), [coverColor, sample]);
  const target = story?.data.language ?? language ?? setting.language;
  const [menu, setMenu] = useState<Menu>();
  const [pausedOverride, setPausedOverride] = useState<boolean>();
  const paused = pausedOverride ?? !setting.autoFollow;
  const [mark, setMark] = useState<number | undefined>(initialLine);
  const close = () => setMenu(undefined);
  const showLine = useCallback((index: number) => setMenu(index), []);
  const timed = track?.data.lyricsTiming !== "plain";
  const device = timed && !!deviceMedia;
  const delay = useTimestampDelayInSeconds(track?.id);
  const sections = useProcessLyrics({ story: story?.data, track: track?.data });
  const rows = useMemo<LyricRow[]>(() => sections.flatMap((section, sectionIndex) =>
    section.lyrics.map((lyric, index) => ({
      lyric, sectionIndex, note: index === 0 ? section.note : null,
      facts: index === 0 ? section.facts : undefined, startsSection: index === 0,
    }))), [sections]);
  const { frame, getReactionTime } = usePlaybackFrame(
    device && track ? deviceMedia?.sessionKey : undefined, rows, delay, track?.data.durationInSeconds ?? 0
  );
  const example = useSample(sample, rows.length, initialLine, menu !== undefined);
  const activeIndex = sample ? example.line : frame?.activeIndex ?? -1;
  const activeSection = rows[activeIndex]?.sectionIndex;
  const noOverview = !story?.data.overview?.trim() && (overviewReady || generation?.requestFailed);
  const listen = setting.readingMode === "listen";
  const opening = noOverview || listen ? "unavailable" : generation && !isCompleted && device
    ? overviewReady ? "readable" : "waiting"
    : "none";
  const tracking = useTracking<LyricRow>(activeIndex, opening, menu !== undefined ||
    (device && paused) || (sample && !example.running));
  useIncreaseViews(isCompleted && !sample ? story?.id : undefined);

  const card = useMemo(() => track ? {
    trackId: track.id, title: track.data.title, artists: track.data.artists, albumArt: track.data.albumArt, language: target,
  } : undefined, [track, target]);
  const saved = useMemo(() => new Set(card ? shelf.clips.filter(clip => visitKey(clip) === visitKey(card))
    .map(clip => clip.line) : []), [card, shelf.clips]);
  const validMark = mark !== undefined && mark < rows.length ? mark : undefined;
  const position = validMark ?? (tracking.following && activeIndex >= 0 ? activeIndex : tracking.firstVisible);
  useReadingHistory(!sample && (isCompleted || generation) ? card : undefined, position, !isCompleted);

  const { jumpToLine } = tracking;
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || initialLine === undefined || initialLine >= rows.length || !isCompleted) return;
    const next = requestAnimationFrame(() => {
      restored.current = true;
      jumpToLine(initialLine, false);
    });
    return () => cancelAnimationFrame(next);
  }, [initialLine, rows.length, jumpToLine, isCompleted]);

  const goTo = (line: number) => {
    if (!rows[line]) return;
    if (device) setPausedOverride(true);
    if (sample) {
      example.setRunning(false);
      example.setLine(line);
    }
    close();
    setMark(line);
    jumpToLine(line);
  };
  const toggleFollow = () => {
    setPausedOverride(!paused);
    if (paused) {
      setMark(undefined);
      tracking.handleMoveToCurrent();
    }
  };
  const findVersion = () => {
    if (deviceMedia) {
      suggestSearch(deviceMedia.title, deviceMedia.artist);
      setIsSynced(false);
    } else if (track) suggestSearch(track.data.title, track.data.artists[0]);
    router.dismissTo("/search");
  };
  const header = sample ? "무음 예시" : !timed ? "읽기 전용" : device ? paused ? "자동 이동 꺼짐" : "기기 연동 중" : "가사 해석";
  const detailIndex = typeof menu === "number" ? menu : undefined;
  return (
    <View style={styles.wrapper}>
      <HeaderConfig backgroundColor={background} title={header} trackId={timed ? track?.id : undefined}
        language={target} sample={sample} onSettingsChange={open => setMenu(open ? "settings" : undefined)}
        onDisplay={() => setMenu("reading")} onFind={rows.length ? () => setMenu("find") : undefined}
        onToggle={device && track ? toggleFollow : undefined} paused={paused} />
      <View style={[styles.viewport, { paddingLeft: left, paddingRight: right }]}>
        <FlatList
          ref={tracking.listRef}
          style={styles.content}
          contentContainerStyle={{ paddingBottom: sample ? 0 : bottom }}
          data={rows}
          keyExtractor={(_row, index) => String(index)}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          onScrollBeginDrag={() => { setMark(undefined); tracking.handleDrag(); }}
          onBegan={tracking.handleContactStart}
          onActivated={tracking.handleContactStart}
          onCancelled={tracking.handleContactEnd}
          onFailed={tracking.handleContactEnd}
          onEnded={tracking.handleContactEnd}
          onViewableItemsChanged={tracking.handleViewableItemsChanged}
          onScrollToIndexFailed={tracking.handleScrollToIndexFailed}
          ListHeaderComponent={
            <View style={styles.topContent}>
              <Intro title={title} artists={track?.data.artists ?? (deviceMedia ? [deviceMedia.artist] : undefined)}
                album={track?.data.album ?? deviceMedia?.album} albumArt={art} coverColor={background}
                sample={sample} publishedAt={track?.data.publishedAt} />
              {sample ? <Text style={styles.helper}>소리 없이 가사만 따라가요. 한 줄을 눌러 저장해 보세요.</Text> :
                story ? <StoryInfo story={story} isCompleted={isCompleted} /> :
                <View style={styles.loading}>
                  <ActivityIndicator color={colors.accent} size="small" />
                  <Text style={styles.status} accessibilityLiveRegion="polite">{!track ? "곡 정보를 찾고 있어요." :
                    generation?.requestFailed ? "원문을 먼저 읽을 수 있어요." : "해석을 준비하고 있어요."}</Text>
                </View>}
              {track && <View style={styles.modes}><ModeSwitch /></View>}
              {track && !listen && <Overview overview={story?.data.overview}
                facts={story?.data.generation?.overview?.groundedFacts} ready={overviewReady}
                onExpand={tracking.handleExpand} />}
              {generation && <GenerationStatus {...generation} />}
              {!timed && <Text style={styles.helper}>시간 정보가 없어요. 원하는 줄로 직접 이동할 수 있어요.</Text>}
              {deviceMedia && <Pressable accessibilityRole="button" onPress={findVersion} style={styles.alternate}>
                <MaterialIcons name="manage-search" color={colors.accent} size={20} />
                <Text style={styles.action}>다른 버전 찾기</Text>
              </Pressable>}
            </View>
          }
          renderItem={({ item, index }) => <Lyrics row={item} index={index} activeSection={activeSection === item.sectionIndex}
            activeLine={index === activeIndex} marked={validMark === index} saved={saved.has(index)} onSelect={showLine} />}
          ListFooterComponent={<LyricsFooter provider={sample ? undefined : story?.data.lyricsProvider} />}
        />
        <LayoutAnimationConfig skipEntering>
          {tracking.showMoveToCurrent && menu === undefined && !sample &&
            <MoveToCurrent currentIsAbove={tracking.currentIsAbove}
              onPress={() => paused ? goTo(activeIndex) : tracking.handleMoveToCurrent()} />}
          {story && frame && isCompleted && !sample && menu === undefined && (
            <PlaybackReactions key={`${story.id}:${frame.sessionKey}:${frame.seekVersion}`}
              storyId={story.id} bucketIndex={frame.bucketIndex} getReactionTime={getReactionTime} />
          )}
        </LayoutAnimationConfig>
      </View>
      {sample && <SampleControls sample={example} move={line => {
        example.setLine(line);
        setMark(undefined);
        jumpToLine(line);
      }} />}
      {menu === "reading" && <ReadingOptions onClose={() => { setPausedOverride(undefined); close(); }} />}
      {menu === "find" && <LineFinder rows={rows} onClose={close} onMove={goTo} />}
      {detailIndex !== undefined && card && rows[detailIndex] && <LineDetails line={detailIndex}
        row={rows[detailIndex]} card={card} note={sections[rows[detailIndex].sectionIndex]?.note} onClose={close} />}
    </View>
  );
}
