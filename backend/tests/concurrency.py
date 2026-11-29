import asyncio
from collections.abc import Coroutine
from typing import Any


async def run_concurrently[ResultT](
    *coroutines: Coroutine[Any, Any, ResultT],
) -> list[ResultT]:
    results = await asyncio.gather(*coroutines, return_exceptions=True)
    errors = [result for result in results if isinstance(result, BaseException)]
    if errors:
        raise errors[0]
    return [result for result in results if not isinstance(result, BaseException)]
