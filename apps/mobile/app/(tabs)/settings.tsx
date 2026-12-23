import AccountCard from "@/comp/AccountCard";
import { PALETTES, schemeOf, type Palette, type Scheme } from "@/theme/palette";
import {
  getThemeChoice,
  setThemeChoice,
  THEME_CHOICES,
  type ThemeChoice,
} from "@/theme/themeChoice";
import Ionicons from "@expo/vector-icons/Ionicons";
import Constants from "expo-constants";
import { type ComponentProps, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/*
 * Which edges the SafeAreaView pads. Not the bottom: the tab bar below this
 * screen already pads for the system navigation bar, and SafeAreaView pads
 * by the whole window's insets, not its own position. The full reason is
 * at SAFE_EDGES in comp/ExpenseListScreen.tsx.
 */
const SAFE_EDGES = ["top", "left", "right"] as const;

type IconName = ComponentProps<typeof Ionicons>["name"];

/*
 * What each segment shows. YOURS TO RESTYLE — the words included.
 *
 * Two icons each: filled while it is picked, outline otherwise. That is the
 * tab bar's rule too.
 *
 * A Record keyed by ThemeChoice, so a fourth choice added to
 * theme/themeChoice.ts is a type error here until it has a label, instead
 * of a segment with no text.
 */
const SEGMENTS: Record<
  ThemeChoice,
  { label: string; filled: IconName; outline: IconName }
> = {
  system: {
    label: "System",
    filled: "phone-portrait",
    outline: "phone-portrait-outline",
  },
  light: { label: "Light", filled: "sunny", outline: "sunny-outline" },
  dark: { label: "Dark", filled: "moon", outline: "moon-outline" },
};

export default function Settings() {
  /*
   * Its own hook, not a prop: this screen owns every surface it draws on,
   * out to the page. Session 36's rule — a component that cannot end up
   * disagreeing with a surface it does not own may read the scheme itself.
   */
  const scheme = schemeOf(useColorScheme());
  const c = PALETTES[scheme];
  const styles = STYLES[scheme];

  /*
   * Which segment is highlighted.
   *
   * getThemeChoice is passed as the FUNCTION, not called: useState runs it
   * once, before the first render, so the very first frame already
   * highlights the saved choice. Read in an effect instead, the screen would
   * open on "System" for one frame and then jump. Same shape as the 6a
   * initialisers.
   *
   * Local state is enough, with no listener, because THIS SCREEN IS THE
   * ONLY WRITER. The phone switching dark/light changes the scheme, not the
   * choice: "System" stays "System".
   */
  const [picked, setPicked] = useState<ThemeChoice>(getThemeChoice);

  function pick(choice: ThemeChoice) {
    try {
      // Save-and-apply FIRST. It can throw (the key-value file failing to
      // write), and if it does the highlight must not move to a choice that
      // was never saved — the next launch would quietly undo it.
      setThemeChoice(choice);
      setPicked(choice);
    } catch (e: unknown) {
      if (__DEV__) console.warn(`theme: could not save "${choice}"`, e);
    }
  }

  return (
    <SafeAreaView style={styles.screen} edges={SAFE_EDGES}>
      <View style={styles.header}>
        <Text style={styles.title}>Settings</Text>
      </View>

      {/* Everything fits on the emulator. It scrolls for a small phone, or for
          a person who has set large text. */}
      <ScrollView contentContainerStyle={styles.content}>
        <AccountCard />

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Appearance</Text>

          {/*
            The segmented control. The track is one card; the picked segment is
            an inverted pill on it.

            NO android_ripple on the segments, deliberately. A segment's
            background changes every time the selection moves, and Session 35
            proved android_ripple bakes the background into a native drawable
            when the view is created — after which a colour change does not
            repaint. The highlight would likely stay on the old segment with
            nothing thrown. Tap feedback comes from the `pressed` style instead,
            which is a plain style value and cannot go stale.
          */}
          <View style={styles.track} accessibilityRole="radiogroup">
            {THEME_CHOICES.map((choice) => {
              const on = choice === picked;
              const { label, filled, outline } = SEGMENTS[choice];
              return (
                <Pressable
                  key={choice}
                  onPress={() => pick(choice)}
                  accessibilityRole="radio"
                  accessibilityLabel={label}
                  accessibilityState={{ checked: on }}
                  style={({ pressed }) => [
                    styles.segment,
                    on && styles.segmentOn,
                    // Only the unpicked ones fade: pressing the picked segment
                    // does nothing (setThemeChoice returns early), so it should
                    // not look like it did something.
                    pressed && !on && styles.segmentPressed,
                  ]}
                >
                  <Ionicons
                    name={on ? filled : outline}
                    size={22}
                    color={on ? c.selectedInk : c.textDim}
                  />
                  <Text style={[styles.segmentText, on && styles.segmentTextOn]}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Both words come from app.json, so they can't disagree with it. */}
        <Text style={styles.version}>
          {Constants.expoConfig?.name} {Constants.expoConfig?.version}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

// YOURS TO RESTYLE — every size and spacing. The colours come from the
// palette; change those in theme/palette.ts, not here.
function makeStyles(c: Palette) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.page },
    header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },
    /*
     * textStrong is #FFFFFF in dark — exactly what this title was before it
     * was themed — so dark mode does not move.
     */
    title: { color: c.textStrong, fontSize: 20, fontWeight: "700" },

    // flexGrow makes the content at least as tall as the screen. That is what
    // lets the version line sit at the bottom.
    content: { flexGrow: 1, paddingTop: 4, paddingBottom: 20 },

    // 12, so this card lines up with the top card and with every list card.
    section: { paddingHorizontal: 12, paddingTop: 28 },
    /*
     * textDim on the light page reads 4.54 against a 4.5 floor. This makes
     * it the FOURTH label on that tripwire, after BottomSheet's title,
     * CategorySheet's counts and IconPicker's empty state. The version line
     * below is the fifth. Darken `page` and this fails with them.
     */
    sectionLabel: {
      color: c.textDim,
      fontSize: 13,
      letterSpacing: 0.5,
      textTransform: "uppercase",
      // Starts level with the title above: 12 + 8 = 20.
      paddingHorizontal: 8,
      paddingBottom: 8,
    },

    /*
     * The track is `card`: 1.23 off the page in dark, 1.12 in light — the
     * same lift every card in the app has. The same corners as a list card.
     */
    track: {
      flexDirection: "row",
      backgroundColor: c.card,
      borderRadius: 16,
      padding: 4,
    },
    segment: {
      flex: 1,
      alignItems: "center",
      gap: 6,
      paddingVertical: 12,
      // The track's 16 minus its padding of 4, so the two curves run parallel.
      borderRadius: 12,
    },
    // 14.52 against the track in dark, 17.01 in light.
    segmentOn: { backgroundColor: c.selectedBg },
    segmentPressed: { opacity: 0.6 },
    // Unpicked words: textDim on the card track, 5.24 dark / 5.07 light.
    segmentText: { color: c.textDim, fontSize: 14, fontWeight: "600" },
    // 14.52 on selectedBg in dark, 17.01 in light.
    segmentTextOn: { color: c.selectedInk },

    // marginTop auto takes all the free space above it, which pushes this line
    // to the bottom. The padding is the least room it keeps when there is none.
    version: {
      marginTop: "auto",
      paddingTop: 24,
      color: c.textDim,
      fontSize: 12,
      textAlign: "center",
    },
  });
}

/*
 * Built twice at module load, once per palette — the shape every themed file
 * in this project uses.
 */
const STYLES: Record<Scheme, ReturnType<typeof makeStyles>> = {
  dark: makeStyles(PALETTES.dark),
  light: makeStyles(PALETTES.light),
};