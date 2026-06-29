from fastapi import APIRouter, Depends
from ..auth import require_token
from ..workflows.engine import WORKFLOW, TERMINAL


router = APIRouter(prefix="/v1/workflows", tags=["workflows"], dependencies=[Depends(require_token)])


@router.get("/default")
def get_default_workflow():
    """Return the active workflow definition. The dashboard renders this as a graph."""
    return {
        "states": list(WORKFLOW.keys()),
        "transitions": [
            {"from": s, "trigger": t, "to": d}
            for s, ts in WORKFLOW.items()
            for t, d in ts.items()
        ],
        "terminal": list(TERMINAL),
    }
