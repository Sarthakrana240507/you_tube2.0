import axios from "axios";
import jwt from "jsonwebtoken";
import { ApiError } from "../utils/http.js";

const CERTS_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

async function downloadCerts() {
  const response = await axios.get(CERTS_URL, { timeout: 8000 });
  const maxAge = Number(/max-age=(\d+)/.exec(response.headers["cache-control"] || "")?.[1] || 3600);
  return { certs: response.data, expiresAt: Date.now() + maxAge * 1000 };
}

/**
 * Verifies a Firebase ID token with Google's public certificates.
 * No service account key is needed, only the project id.
 */
export function createGoogleVerifier(projectId, fetchCerts = downloadCerts) {
  let cache;

  return async function verify(idToken) {
    const invalid = new ApiError(401, "Google sign-in could not be verified", "INVALID_GOOGLE_TOKEN");
    const header = jwt.decode(idToken, { complete: true })?.header;
    if (!header?.kid) throw invalid;

    if (!cache || cache.expiresAt <= Date.now() || !cache.certs[header.kid]) {
      try {
        cache = await fetchCerts();
      } catch {
        throw new ApiError(502, "Could not reach Google to verify the sign-in");
      }
    }
    if (!cache.certs[header.kid]) throw invalid;

    let claims;
    try {
      claims = jwt.verify(idToken, cache.certs[header.kid], {
        algorithms: ["RS256"],
        audience: projectId,
        issuer: `https://securetoken.google.com/${projectId}`,
      });
    } catch {
      throw invalid;
    }
    // The e-mail address is used to find the account, so Google must have verified it.
    if (!claims.sub || !claims.email || !claims.email_verified || claims.firebase?.sign_in_provider !== "google.com") {
      throw invalid;
    }
    return { uid: claims.sub, email: claims.email.toLowerCase(), name: claims.name, image: claims.picture };
  };
}
