import logging
import sys

from config import Config


def configure_logging(app):
    """Configure application and root logging."""
    level_name = getattr(Config, "LOG_LEVEL", "INFO")
    level = getattr(logging, str(level_name).upper(), logging.INFO)

    app.logger.setLevel(level)
    logging.getLogger("werkzeug").setLevel(logging.INFO)

    if app.debug or app.testing:
        return

    handler = logging.StreamHandler(sys.stdout)
    handler.setLevel(level)
    handler.setFormatter(
        logging.Formatter(
            "%(asctime)s %(levelname)s [%(name)s] %(message)s",
            datefmt="%Y-%m-%dT%H:%M:%S%z",
        )
    )
    root = logging.getLogger()
    if not root.handlers:
        root.addHandler(handler)
    root.setLevel(level)
