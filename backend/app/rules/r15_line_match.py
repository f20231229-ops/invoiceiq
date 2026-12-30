from app.rules.base import RuleContext, result
from app.schemas import RuleStatus

ID = "R15"


def run(rc: RuleContext):
    return result(rc, ID, RuleStatus.SKIP, "Line-level matching is switched off in the rules configuration")
