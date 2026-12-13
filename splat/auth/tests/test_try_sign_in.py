import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import try_sign_in


def test_reads_an_alternate_public_configuration(tmp_path):
    config = tmp_path / "config.ts"
    config.write_text('url: "https://api.example"\ndomain: "https://auth.example"\nclientId: "public-id"\n')
    assert try_sign_in.read_config(config) == ("https://auth.example", "public-id", "https://api.example")


def test_missing_config_values_are_rejected(tmp_path):
    config = tmp_path / "config.ts"
    config.write_text('domain: "https://auth.example"\n')
    with pytest.raises(SystemExit, match="No valid sign-in configuration"):
        try_sign_in.read_config(config)
