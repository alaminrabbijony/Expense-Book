import {
  GoogleOneTapSignIn,
  isSuccessResponse,
} from "react-native-nitro-google-signin";

// The ID of our SERVER in Google Cloud (the "Web" client), not of this app.
// Google writes it inside the token. In step 8c our server looks for it there,
// to know that the token was made for us and not for some other app.
const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

export type GoogleSignInResult =
  | { type: "signedIn"; idToken: string; email: string | null }
  | { type: "cancelled" }
  | { type: "failed" };

/*
 * DEV ONLY. Prints what is written in the token, never the token itself:
 * until it ends, whoever holds it can sign in to our server as this person.
 *
 * A token is three parts with dots between them. The middle part is JSON
 * written in base64url. atob() reads normal base64, which has + and / where
 * base64url has - and _, so those two are changed back first.
 */
const logToken = (idToken: string): void => {
  const middle = idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const { email, aud, exp } = JSON.parse(atob(middle));
  const minutes = Math.round((exp * 1000 - Date.now()) / 60_000);
  console.log(
    `google: token arrived\n  email: ${email}\n  aud: ${aud}\n  ends in: ${minutes} min`,
  );
};

/**
 * Open Google's account picker and wait for the person to choose.
 *
 * It never throws. Closing the picker is a normal thing to do, so it has its
 * own answer instead of being an error.
 */
export const signInWithGoogle = async (): Promise<GoogleSignInResult> => {
  try {
    if (!WEB_CLIENT_ID) {
      throw new Error("EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is not set");
    }

    // Google must know which server the token is for before it can make one.
    // This is cheap, so it runs on every tap and nobody has to remember it.
    GoogleOneTapSignIn.configure({ webClientId: WEB_CLIENT_ID });

    // The picker belongs to Google Play Services, an app that some phones
    // don't have. This throws there.
    await GoogleOneTapSignIn.checkPlayServices();

    const response = await GoogleOneTapSignIn.presentExplicitSignIn();

    if (isSuccessResponse(response)) {
      const { idToken, user } = response.data;
      if (__DEV__) logToken(idToken);
      return { type: "signedIn", idToken, email: user.email };
    }

    if (response.type === "cancelled") {
      if (__DEV__) {
        console.log(
          "google: closed without an account. If you DID pick one, " +
            "check the SHA-1 and the package name in Google Cloud.",
        );
      }
      return { type: "cancelled" };
    }

    throw new Error("Google found no account on this phone");
  } catch (err) {
    if (__DEV__) {
      console.log(
        `google: failed (${err instanceof Error ? err.message : String(err)})`,
      );
    }
    return { type: "failed" };
  }
};