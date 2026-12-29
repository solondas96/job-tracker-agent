import html
import re

from bs4 import BeautifulSoup

BLOCKS = ["p", "li", "br", "div", "h1", "h2", "h3", "h4", "h5", "tr", "ul", "ol"]


def html_to_text(value: str) -> str:
    """Readable plain text, one line per block. Handles HTML that was escaped once."""
    if not value:
        return ""
    if "<" not in value and "&lt;" in value:
        value = html.unescape(value)
    soup = BeautifulSoup(value, "html.parser")
    for tag in soup(["script", "style"]):
        tag.decompose()
    for tag in soup.find_all(BLOCKS):
        tag.append("\n")
    text = soup.get_text().replace("\xa0", " ").replace("\x00", "")
    lines = (re.sub(r"[ \t]+", " ", line).strip() for line in text.splitlines())
    return "\n".join(line for line in lines if line)


def sentences(text: str) -> list[str]:
    parts: list[str] = []
    for line in text.splitlines():
        # Do not split after "U.S." or "e.g."
        parts += re.split(r"(?<=[a-z0-9)][.!?])\s+(?=[A-Z])", line)
    return [p.strip() for p in parts if p.strip()]


def shorten(text: str, limit: int = 280) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    return text if len(text) <= limit else text[: limit - 1].rsplit(" ", 1)[0] + "…"


COMPANY_SUFFIX = re.compile(
    r"\b(inc|llc|ltd|limited|gmbh|corp|corporation|co|company|plc|pvt|private|bv|ag|sa|srl|oy|ab)\b"
)


def normalise_company(name: str) -> str:
    name = re.sub(r"[^\w\s]", " ", name.lower().replace(".", ""))
    stripped = COMPANY_SUFFIX.sub(" ", name)
    return re.sub(r"\s+", "", stripped) or re.sub(r"\s+", "", name)


def normalise_title(title: str) -> str:
    title = title.lower()
    title = re.sub(r"\bsr\b\.?", "senior", title)
    title = re.sub(r"\([^)]*(remote|m/f|f/m|m/w|w/m|all genders)[^)]*\)", " ", title)
    title = re.sub(r"\b(100% )?(fully )?remote\b", " ", title)
    return re.sub(r"[^\w+#]+", " ", title).strip()
