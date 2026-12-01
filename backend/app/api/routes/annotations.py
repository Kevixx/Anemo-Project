from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, status

from app.api.deps import get_annotation_service, get_current_user
from app.schemas.video import AnnotationResponse, AnnotationUpdateRequest
from app.services.annotation_service import AnnotationService

router = APIRouter(
    prefix="/annotations",
    tags=["annotations"],
    dependencies=[Depends(get_current_user)],
)


@router.patch("/{annotation_id}", response_model=AnnotationResponse)
def update_annotation(
    annotation_id: UUID,
    body: AnnotationUpdateRequest,
    service: Annotated[AnnotationService, Depends(get_annotation_service)],
) -> AnnotationResponse:
    bbox_tuple = (
        (body.bbox[0], body.bbox[1], body.bbox[2], body.bbox[3])
        if body.bbox is not None
        else None
    )
    bboxes_list = (
        [(b[0], b[1], b[2], b[3]) for b in body.bboxes]
        if body.bboxes is not None
        else None
    )
    record = service.update_annotation(
        annotation_id=annotation_id,
        timestamp_seconds=body.timestamp_seconds,
        end_timestamp_seconds=body.end_timestamp_seconds,
        clear_end_timestamp=body.clear_end_timestamp,
        species_label=body.species_label,
        count=body.count,
        notes=body.notes,
        status=body.status,
        bbox=bbox_tuple,
        bboxes=bboxes_list,
        clear_bbox=body.clear_bbox,
    )
    return AnnotationResponse.from_record(record)


@router.delete("/{annotation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_annotation(
    annotation_id: UUID,
    service: Annotated[AnnotationService, Depends(get_annotation_service)],
) -> None:
    service.delete_annotation(annotation_id)
