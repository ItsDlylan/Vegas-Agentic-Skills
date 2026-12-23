#!/bin/zsh
# The split order take's reset, kept as an example: it undoes each thing that take changes. Write your own per take.
cd "${1:?Usage: example-reset.sh <project folder>}" || exit 1
php artisan tinker --execute '
$order = \App\Models\Order::query()->findOrFail(1001);
echo $order->shipments()->delete(), " shipments removed\n";
$order->update(["split_at" => null]);'
