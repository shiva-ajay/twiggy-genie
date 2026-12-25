from fastapi import APIRouter

from app.api.deps import Session
from app.core.config import get_settings
from app.schemas.user import EvalTokenInput, EvalTokenOutput
from app.services import user_service

router = APIRouter(prefix="/api/eval", tags=["evals"])


@router.post("/token")
async def create_eval_token(data: EvalTokenInput, session: Session) -> EvalTokenOutput:
    """Create a fresh test user. The path and format are fixed by the brief."""
    user = await user_service.create_eval_user(session, data)
    token = user_service.make_token(user, days=get_settings().access_token_days)
    return EvalTokenOutput(token=token.token)
