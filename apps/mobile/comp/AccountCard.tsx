import { signInWithGoogle } from "@/api/googleSignIn";
import { PALETTES, schemeOf, type Palette, type Scheme } from "@/theme/palette";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, useColorScheme, View } from "react-native";

/*
 * The top card of the Settings tab: who is signed in. YOURS TO RESTYLE, the
 * words included.
 *
 *   no account:  an empty person, and "+ Add" under it
 *   signed in:   the first letter of the email, and the email under it
 *
 * The email lives in useState, so it is gone when the app closes. Saving a
 * login is step 8f.
 */
export default function AccountCard() {
  const scheme = schemeOf(useColorScheme());
  const c = PALETTES[scheme];
  const styles = STYLES[scheme];

  const [email, setEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const add = async () => {
    setBusy(true);
    setFailed(false);
    const result = await signInWithGoogle();
    setBusy(false);

    // "cancelled" needs nothing here: the person closed the picker themselves.
    if (result.type === "signedIn") setEmail(result.email ?? "Google account");
    if (result.type === "failed") setFailed(true);
  };

  const note = email
    ? "Google account"
    : failed
      ? "Could not sign in. Please try again."
      : "An account is optional.";

  return (
    <View style={styles.card}>
      <View style={styles.circle}>
        {email ? (
          <Text style={styles.letter}>{email[0].toUpperCase()}</Text>
        ) : (
          <Ionicons name="person" size={62} color={c.heroLabel} />
        )}
      </View>

      {email ? (
        <Text style={styles.email} numberOfLines={1}>
          {email}
        </Text>
      ) : (
        <Pressable
          onPress={add}
          // The picker needs a moment to open. A second tap in that moment
          // would ask Google for a second one.
          //
          // No android_ripple: the theme is switched on this same screen, and
          // a button with a ripple keeps its old colour (Session 35).
          disabled={busy}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Add a Google account"
          style={({ pressed }) => [
            styles.add,
            (pressed || busy) && styles.addDimmed,
          ]}
        >
          <Ionicons name="add" size={20} color={c.addIcon} />
          <Text style={styles.addText}>Add</Text>
        </Pressable>
      )}

      {/* Only the first line changes. The second is always true, also right
          after a sign-in failed, and it keeps the card the same height. */}
      <Text style={[styles.note, failed && styles.noteFailed]}>{note}</Text>
      <Text style={styles.note}>Your expenses are saved on this phone.</Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    // The same top card as on Home: black in light mode, white in dark mode,
    // with the same corners and the same margins.
    card: {
      marginHorizontal: 12,
      paddingHorizontal: 20,
      paddingTop: 28,
      paddingBottom: 24,
      borderRadius: 28,
      backgroundColor: c.heroBg,
      alignItems: "center",
    },
    // The same size as the big circle on a category's page.
    circle: {
      width: 124,
      height: 124,
      borderRadius: 62,
      marginBottom: 18,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.heroIconBg,
    },
    letter: { color: c.heroInk, fontSize: 54, fontWeight: "700" },

    // The button and the email take turns in the same place, so they have the
    // same height and the same room under them.
    //
    // The button's two colours are the ones of Home's round +.
    add: {
      height: 40,
      marginBottom: 14,
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingLeft: 16,
      paddingRight: 20,
      borderRadius: 20,
      backgroundColor: c.addBg,
    },
    addDimmed: { opacity: 0.6 },
    addText: { color: c.addIcon, fontSize: 16, fontWeight: "700" },
    email: {
      lineHeight: 40,
      marginBottom: 14,
      maxWidth: "100%",
      color: c.heroInk,
      fontSize: 20,
      fontWeight: "700",
    },

    note: { color: c.heroLabel, fontSize: 13, lineHeight: 19 },
    // Error text on this card has its own red, because the card is the one
    // surface that inverts. See heroDangerInk in theme/palette.ts.
    noteFailed: { color: c.heroDangerInk },
  });

const STYLES: Record<Scheme, ReturnType<typeof makeStyles>> = {
  dark: makeStyles(PALETTES.dark),
  light: makeStyles(PALETTES.light),
};