import importlib
import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def load(emails="Me@Example.com, other@example.com"):
    os.environ["INVITED_EMAILS"] = emails
    import pre_signup

    return importlib.reload(pre_signup)


def event(source="PreSignUp_ExternalProvider", email="me@example.com", verified="true"):
    attributes = {"email": email}
    if verified is not None:
        attributes["email_verified"] = verified
    return {"triggerSource": source, "request": {"userAttributes": attributes}, "response": {}}


def test_invited_and_verified_is_confirmed():
    result = load().handler(event(), None)
    assert result["response"]["autoConfirmUser"] is True
    assert result["response"]["autoVerifyEmail"] is True


def test_email_match_ignores_case_and_spaces():
    assert load().handler(event(email="  ME@example.COM "), None)["response"]["autoConfirmUser"]
    assert load("  me@example.com  ").handler(event(), None)["response"]["autoConfirmUser"]


def test_uninvited_is_refused():
    with pytest.raises(Exception, match="has not been invited"):
        load().handler(event(email="stranger@example.com"), None)


def test_unverified_email_is_refused_even_when_listed():
    module = load()
    for verified in ("false", None, ""):
        with pytest.raises(Exception, match="has not been invited"):
            module.handler(event(verified=verified), None)


def test_password_sign_up_is_refused():
    with pytest.raises(Exception, match="invitation only"):
        load().handler(event(source="PreSignUp_SignUp"), None)


def test_admin_created_users_pass_through():
    result = load().handler(event(source="PreSignUp_AdminCreateUser", email="anyone@example.com"), None)
    assert result["response"] == {}


def test_empty_list_refuses_everyone():
    with pytest.raises(Exception, match="has not been invited"):
        load("").handler(event(), None)
