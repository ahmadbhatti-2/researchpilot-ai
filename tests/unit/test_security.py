from __future__ import annotations

import uuid

import pytest
from app.core.security import (
    create_access_token,
    create_refresh_token,
    create_stream_token,
    decode_token,
    hash_password,
    verify_password,
)

SECRET = "test-secret-long-enough-for-hs256-signing"
USER = uuid.uuid4()


def test_password_round_trip() -> None:
    stored = hash_password("correct horse battery staple")
    assert stored != "correct horse battery staple"
    assert verify_password("correct horse battery staple", stored)
    assert not verify_password("wrong password", stored)


def test_tokens_carry_their_kind() -> None:
    access = create_access_token(USER, SECRET, 30)
    assert decode_token(access, SECRET, "access") == USER
    with pytest.raises(ValueError):
        decode_token(access, SECRET, "refresh")


def test_refresh_and_stream_tokens_decode() -> None:
    assert decode_token(create_refresh_token(USER, SECRET, 30), SECRET, "refresh") == USER
    assert decode_token(create_stream_token(USER, SECRET), SECRET, "stream") == USER


def test_tampered_token_is_rejected() -> None:
    access = create_access_token(USER, SECRET, 30)
    with pytest.raises(ValueError):
        decode_token(access, "some-other-secret-long-enough-for-hs256", "access")
