'use client';

import { Button, Group, Stack, Text, Title } from '@mantine/core';
import NextLink from 'next/link';

/** The body of the 404 page; the caller decides whether it needs the shell. */
export function NotFoundContent() {
  return (
    <Stack align="center" justify="center" gap="xs" ta="center" py={80}>
      <Text fz={72} lh={1} aria-hidden>
        🪐
      </Text>
      <Title order={1} fz={{ base: 64, sm: 96 }} lh={1} c="dimmed">
        404
      </Title>
      <Title order={2} mt="sm">
        Lost in space
      </Title>
      <Text c="dimmed" maw={420}>
        There is nothing at this address. The page may have moved, or the link
        may have a typo in it.
      </Text>
      <Group mt="lg">
        <Button component={NextLink} href="/">
          Back home
        </Button>
        <Button component={NextLink} href="/portfolio" variant="default">
          See the projects
        </Button>
      </Group>
    </Stack>
  );
}
