"""Cognito pre-sign-up trigger: only invited, verified Google accounts may create an account.

Runs before Cognito creates a user, so a refused person leaves nothing behind. It runs only the first
time someone signs in; to lock out someone already signed up, disable their user in the pool.
"""

import os

INVITED = {
    email.strip().lower()
    for email in os.environ.get("INVITED_EMAILS", "").split(",")
    if email.strip()
}


def handler(event, _context):
    source = event.get("triggerSource", "")
    if source == "PreSignUp_AdminCreateUser":
        return event
    if source != "PreSignUp_ExternalProvider":
        raise Exception("Sign-up is by invitation only.")

    attributes = event.get("request", {}).get("userAttributes", {})
    email = (attributes.get("email") or "").strip().lower()
    verified = str(attributes.get("email_verified", "")).lower() == "true"
    if not verified or email not in INVITED:
        raise Exception("This account has not been invited.")

    event["response"]["autoConfirmUser"] = True
    event["response"]["autoVerifyEmail"] = True
    return event
