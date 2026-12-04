"""SSRF guard: the one function every outbound fetch must pass through.

A search provider is not a trust boundary. A URL from Tavily is as untrusted as a URL typed by an
attacker, and the worker usually runs inside a network that can reach the database, Redis and cloud
metadata. So a fetch is only allowed after:

1. the scheme is `http`/`https` (no `file:`, `gopher:`, `data:`),
2. the host is not a known metadata name,
3. DNS is resolved and **every** returned address is public,
4. the same check runs again after every redirect — a `302` to `169.254.169.254` is the classic
   bypass.

Known residual gap: between our DNS lookup and the socket connect a resolver could answer
differently (DNS rebinding). Closing that needs IP pinning with SNI override, which `httpx` does
not expose publicly; the redirect revalidation above removes the cheap version of the attack.
"""

from __future__ import annotations

import asyncio
import ipaddress
import socket
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit, urlunsplit

ALLOWED_SCHEMES = ("http", "https")

BLOCKED_HOSTNAMES = frozenset(
    {
        "localhost",
        "localhost.localdomain",
        "metadata",
        "metadata.google.internal",
        "metadata.goog",
        "instance-data",
        "100.100.100.200",  # Alibaba metadata, also covered by the IP check
        "169.254.169.254",  # AWS/GCP/Azure metadata, also covered by the IP check
    }
)

# Names that only exist inside a private network. Blocking the suffix is safer than resolving them.
BLOCKED_SUFFIXES = (".localhost", ".local", ".internal", ".home.arpa")

BLOCKED_NETWORKS = tuple(
    ipaddress.ip_network(net)
    for net in (
        "0.0.0.0/8",  # "this network"
        "10.0.0.0/8",  # private
        "100.64.0.0/10",  # carrier-grade NAT
        "127.0.0.0/8",  # loopback
        "169.254.0.0/16",  # link-local, cloud metadata
        "172.16.0.0/12",  # private
        "192.0.0.0/24",  # IETF protocol assignments
        "192.0.2.0/24",  # documentation
        "192.168.0.0/16",  # private
        "198.18.0.0/15",  # benchmarking
        "198.51.100.0/24",  # documentation
        "203.0.113.0/24",  # documentation
        "224.0.0.0/4",  # multicast
        "240.0.0.0/4",  # reserved
        "::/128",  # unspecified
        "::1/128",  # loopback
        "fc00::/7",  # unique local
        "fe80::/10",  # link-local
        "ff00::/8",  # multicast
        "2001:db8::/32",  # documentation
    )
)


class BlockedTarget(ValueError):
    """The URL points somewhere a research job must never reach."""


@dataclass(frozen=True, slots=True)
class Target:
    """A URL that passed the static checks, plus the addresses DNS returned for it."""

    url: str
    host: str
    port: int
    ips: tuple[str, ...]


def _normalize_host(host: str) -> str:
    return host.strip().strip("[]").rstrip(".").lower()


def _is_blocked_ip(raw: str) -> bool:
    try:
        address = ipaddress.ip_address(raw)
    except ValueError:
        return True  # unparsable address: assume the worst
    if isinstance(address, ipaddress.IPv6Address):
        mapped = address.ipv4_mapped
        if mapped is not None:
            address = mapped
        elif address.scope_id:
            return True  # fe80::1%eth0 style zone ids are always suspicious
    return any(address in network for network in BLOCKED_NETWORKS)


def parse_target(url: str) -> Target:
    """Static checks only: scheme, host shape, obvious metadata names/IP literals. No DNS."""
    if not url or any(ch.isspace() or ord(ch) < 32 for ch in url) or "\\" in url:
        raise BlockedTarget("url contains whitespace, control characters or backslashes")

    parts = urlsplit(url)
    if parts.scheme.lower() not in ALLOWED_SCHEMES:
        raise BlockedTarget(f"scheme not allowed: {parts.scheme or '(none)'}")
    if parts.username or parts.password:
        raise BlockedTarget("url with credentials is not allowed")

    host = _normalize_host(parts.hostname or "")
    if not host or "%" in host:
        raise BlockedTarget("url has no usable host")
    if host in BLOCKED_HOSTNAMES or host.endswith(BLOCKED_SUFFIXES):
        raise BlockedTarget(f"host is not fetchable: {host}")

    try:
        port = parts.port or (443 if parts.scheme.lower() == "https" else 80)
    except ValueError as exc:
        raise BlockedTarget("url has an invalid port") from exc
    if not 1 <= port <= 65535:
        raise BlockedTarget("url has an invalid port")

    try:
        literal = ipaddress.ip_address(host)
    except ValueError:
        literal = None
    if literal is not None and _is_blocked_ip(str(literal)):
        raise BlockedTarget(f"ip address is not fetchable: {host}")

    normalized = urlunsplit(
        (parts.scheme.lower(), parts.netloc.lower(), parts.path or "/", parts.query, "")
    )
    return Target(url=normalized, host=host, port=port, ips=(str(literal),) if literal else ())


def ensure_public(host: str, ips: list[str] | tuple[str, ...]) -> tuple[str, ...]:
    """Every resolved address must be public. One bad answer in the list blocks the fetch."""
    resolved = tuple(dict.fromkeys(ips))
    if not resolved:
        raise BlockedTarget(f"could not resolve host: {host}")
    for ip in resolved:
        if _is_blocked_ip(ip):
            raise BlockedTarget(f"host {host} resolves to a non-public address ({ip})")
    return resolved


async def resolve_target(url: str) -> Target:
    """Static validation + DNS, so the caller knows exactly which addresses it is about to hit."""
    target = parse_target(url)
    if target.ips:
        return target

    loop = asyncio.get_running_loop()
    try:
        infos = await loop.run_in_executor(
            None,
            lambda: socket.getaddrinfo(target.host, target.port, proto=socket.IPPROTO_TCP),
        )
    except socket.gaierror as exc:
        raise BlockedTarget(f"could not resolve host: {target.host}") from exc

    ips = [str(info[4][0]) for info in infos]
    return Target(
        url=target.url, host=target.host, port=target.port, ips=ensure_public(target.host, ips)
    )


def resolve_redirect(current_url: str, location: str) -> str:
    """Join a `Location` header and apply the static checks; the caller re-resolves the result."""
    joined = urljoin(current_url, location.strip())
    return parse_target(joined).url
