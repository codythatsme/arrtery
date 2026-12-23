---
status: accepted
---

# MIT, and a release-name parser of our own

arrtery is MIT licensed, like Blood and Rune. Sonarr, Radarr and most projects like this one are GPL, so none of their code, patterns or test files may be copied or translated here, and whoever works on `parse` does not open them. MIT-licensed parsers and their test cases may be used with attribution.

The alternative was GPL-3.0 and Sonarr's excellent test corpus. We gave that up for a licence anyone can build on. The cost is small because arrtery always knows which titles it wants: matching a name to a known title is much easier than understanding any name.

## Consequences

- Real release names used for testing stay out of the repository. Tests here use invented ones.
- When a name is unclear the answer is "unsure", never a guess.
