import { useServerOffline } from "@/api/server";
import { schemeOf, type Scheme } from "@/theme/palette";
import Feather from "@expo/vector-icons/Feather";
import { StyleSheet, useColorScheme, View } from "react-native";

/*
 * YOURS TO RESTYLE: the colours.
 *
 * Two, because the top card inverts: black in light mode, white in dark mode.
 * Yellow on the white card reads 1.41, so it would be almost invisible there.
 * This amber reads 3.80 on it. Yellow on the black card reads 14.88.
 */
const COLOR: Record<Scheme, string> = {
  light: "#FFD60A",
  dark: "#B27700",
};

/*
 * The sign on the top card that the server can't be reached. Online, it draws
 * nothing.
 *
 * Its own component, so that going offline re-renders this icon and not the
 * whole list screen around it.
 */
export default function OfflineIcon() {
  const offline = useServerOffline();
  const scheme = schemeOf(useColorScheme());

  if (!offline) return null;

  return (
    <View
      style={styles.box}
      accessible
      accessibilityLabel="Offline. New expenses are saved on this phone."
    >
      <Feather
        name="wifi-off"
        size={22}
        color={COLOR[scheme]}
        style={styles.mirrored}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    // The same 36 as the ⋯ button, so the two line up across the card.
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    // Takes all the free space to its right, which holds this box at the left
    // edge and leaves the ⋯ where it was.
    marginRight: "auto",
  },
  // Feather draws the line from top-left to bottom-right. Mirrored, it runs
  // from bottom-left to top-right. The wifi waves look the same either way.
  mirrored: { transform: [{ scaleX: -1 }] },
});