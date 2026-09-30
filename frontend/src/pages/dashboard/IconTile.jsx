import React from "react";
import { Flex, Icon } from "@chakra-ui/react";
import { tones } from "./theme";

const IconTile = ({ icon, tone = "teal", size = "35px" }) => {
  const t = tones[tone] || tones.teal;
  return (
    <Flex
      w={size}
      h={size}
      align="center"
      justify="center"
      borderRadius="10px"
      bg={"transparent"}
      color={t.fg}
      flexShrink={0}
    >
      <Icon as={icon} boxSize="18px" />
    </Flex>
  );
};

export default IconTile;